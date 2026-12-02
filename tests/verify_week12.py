"""Verify the week-12 app against a separate MySQL data directory and real HTTP."""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import json
import os
from pathlib import Path
import secrets
import socket
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import uuid

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'docs/evidence'
DATA = ROOT / '.runtime' / ('week12-' + uuid.uuid4().hex[:12])
os.environ['SHUJUKU_DATA_DIR'] = str(DATA)
sys.path.insert(0, str(ROOT))
from desktop_runtime import Runtime, connect, verify_owned
from database_setup import upgrade_database

CHECKS = []


def verify(label):
    CHECKS.append(label)
    print('PASS:', label, flush=True)


def http(path, body=None, method='GET', expected=200):
    req = Request('http://127.0.0.1:8000/api' + path,
                  data=json.dumps(body).encode() if body is not None else None,
                  headers={'Content-Type': 'application/json'}, method=method)
    try:
        with urlopen(req, timeout=12) as response:
            result, status = json.load(response), response.status
    except HTTPError as response:
        result, status = json.load(response), response.status
    assert status == expected, (path, status, result)
    return result


def query(sql, params=None, write=False):
    with connect(database=True) as conn:
        verify_owned(conn)
        with conn.cursor() as cur:
            cur.execute(sql, params)
            if write:
                conn.commit()
                return cur.lastrowid
            return cur.fetchall()


def dated(day='2026-11-18'):
    return {'as_of': day}


def renew(sub_id, due, day=None, seq=0, expected=200):
    return http(f'/subscriptions/{sub_id}/renew',
                {**dated(day or due), 'expected_seq': seq, 'expected_due': due}, 'POST', expected)


def browser_flow():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page(viewport={'width': 1400, 'height': 960})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('dialog', lambda dialog: dialog.accept())
        page.goto('http://127.0.0.1:5173')
        expect(page.locator('#spending')).to_have_text('¥175.00')
        expect(page.locator('#report-payment')).to_contain_text('¥129.00')
        expect(page.locator('#report-idle')).to_contain_text('云屿 2TB 空间')
        page.locator('#as-of').fill('2026-11-18')
        page.locator('#scan-reminders').click()
        expect(page.locator('#notice')).to_contain_text('扫描完成')
        expect(page.locator('#reminders')).to_contain_text('知行课堂')
        page.locator('[data-renew="1"]').click()
        expect(page.locator('#spending')).to_have_text('¥203.00')
        expect(page.locator('#reminders')).to_contain_text('已超过预算')
        expect(page.locator('#report-payment')).to_contain_text('¥74.00')
        expect(page.locator('#report-history')).to_contain_text('云笺笔记')
        page.locator('[data-cancel="3"]').click()
        expect(page.locator('#active-count')).to_have_text('3')
        expect(page.locator('#report-idle')).not_to_contain_text('云屿 2TB 空间')
        expect(page.locator('#report-history tr').filter(has_text='云屿存储').first).to_contain_text('取消订阅')
        expect(page.locator('#spending')).to_have_text('¥203.00')
        page.locator('#monthly-report').screenshot(path=str(OUTPUT / 'week12-monthly.png'))
        page.locator('#open-budget').click()
        page.locator('#budget-form [name=amount]').fill('210')
        page.get_by_role('button', name='保存预算').click()
        expect(page.locator('#budget-limit')).to_contain_text('¥210.00')
        page.locator('#open-asset').click()
        page.locator('#asset-form [name=name]').fill('课堂演示资产')
        page.get_by_role('button', name='保存资产').click()
        asset = page.locator('#asset-records .payment-card').filter(has_text='课堂演示资产')
        asset.get_by_role('button', name='记录使用').click()
        expect(page.locator('#notice')).to_contain_text('已记录资产使用')
        page.locator('#reminders [data-done]').first.click()
        expect(page.locator('#notice')).to_contain_text('已标记完成')
        page.set_viewport_size({'width': 390, 'height': 844})
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        assert not errors, errors
        browser.close()
    verify('Chrome：模拟日期、扫描提醒、续费超支、取消、月报、预算、资产、提醒完成和移动宽度')


def database_flow():
    budget_warning = "SELECT * FROM reminder WHERE dedup_key='budget:1:2026-11'"
    assert len(query(budget_warning)) == 1
    renew(1, '2026-11-18', expected=409)
    assert len(query("SELECT * FROM billing_history WHERE event_key='renew:1:1'")) == 1
    verify('旧版本续费请求被拒绝，只有一条扣费记录')

    http('/subscriptions/4', {'next_billing_date': '2026-11-26'}, 'PATCH')
    assert not query("SELECT * FROM billing_history WHERE event_key LIKE 'renew:4:%'")
    verify('普通编辑预计续费日不触发记账')
    assert http('/reminders/scan', dated(), 'POST')['created'] == 0
    assert http('/subscriptions/3/cancel', dated(), 'POST')['changed'] is False
    assert query("SELECT amount,payment_id FROM billing_history WHERE event_key='cancel:3'") == [
        {'amount': Decimal('0'), 'payment_id': None}]
    assert query("SELECT status FROM reminder WHERE dedup_key='renewal:3:2026-11-22'") == [{'status': 'revoked'}]
    verify('扫描和取消请求去重，取消保留零金额事件并撤销提醒')

    query('''CREATE TRIGGER test_reject_reminder_update BEFORE UPDATE ON reminder FOR EACH ROW
             SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='week12 rollback injection' ''', write=True)
    try:
        http('/subscriptions/4/cancel', dated(), 'POST', 503)
        assert query('SELECT status,auto_renew FROM subscription WHERE id=4') == [{'status': 'active', 'auto_renew': 1}]
        assert not query("SELECT * FROM billing_history WHERE event_key='cancel:4'")
        assert query("SELECT status FROM reminder WHERE dedup_key='renewal:4:2026-11-25'") == [{'status': 'pending'}]
    finally:
        query('DROP TRIGGER test_reject_reminder_update', write=True)
    verify('取消第 3 步失败：状态、已插入的终止记录和原提醒全部回滚')

    renew(2, '2026-11-12')
    assert len(query(budget_warning)) == 1
    november = http('/reports/monthly?month=2026-11&as_of=2026-11-18')
    assert sum(Decimal(str(row['total'])) for row in november['by_payment']) == Decimal('221')
    assert sum(Decimal(str(row['total'])) for row in november['by_category']) == Decimal('221')
    assert [row['id'] for row in november['idle_assets']] == [4]
    verify('超支提醒同月不重复，过程按两种维度均汇总 221 元并返回闲置资产')

    http('/budget?month=2027-01', {'amount': '30'}, 'PUT')
    new_ids = []
    for pay in (1, 2):
        new_ids.append(http('/subscriptions', {'payment_id': pay, 'name': f'并发订阅{pay}',
                        'category': 'other', 'amount': '20', 'next_billing_date': '2027-01-31'}, 'POST', 201)['id'])
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda sub_id: renew(sub_id, '2027-01-31'), new_ids))
    assert all(item['next_billing_date'] == '2027-02-28' for item in results)
    assert len(query("SELECT * FROM reminder WHERE dedup_key='budget:1:2027-01'")) == 1
    assert Decimal(str(http('/dashboard?month=2027-01')['spending'])) == Decimal('40')
    verify('不同支付方式的两个并发扣费合计跨过预算并只提醒一次；月末日期取 2 月 28 日')


def main():
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    (DATA / 'db.json').write_text(json.dumps({'port': port, 'password': secrets.token_urlsafe(24),
                                             'root_password': secrets.token_urlsafe(24)}), encoding='utf-8')
    runtime = Runtime(lambda status: None)
    try:
        runtime.start()
        health = http('/health')
        assert health['stage'] == 'week-12'
        assert len(query('SHOW TABLES')) == 8
        assert len(query('SHOW TRIGGERS')) == 2
        with connect(database=True) as conn:
            verify_owned(conn)
            with conn.cursor() as cur:
                upgrade_database(cur, ROOT)
            conn.commit()
        assert len(query('SELECT * FROM billing_history')) == 6
        verify('隔离 MySQL 首次启动：8 张表、2 个触发器，重复执行升级不重复导入')
        browser_flow()
        database_flow()
    finally:
        runtime.stop()
    OUTPUT.joinpath('week12-integration.json').write_text(json.dumps(
        {'mysql_version': health['version'], 'browser': 'Chrome via Playwright', 'checks': CHECKS},
        ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
