# 屿账 · 个人数字资产与订阅服务管理系统

数据库课程大作业，第 12 周试用版。MySQL 8 / FastAPI / PyMySQL 原生 SQL / 原生 HTML、CSS、JavaScript，前后端分离，无 ORM。初始业务数据全部虚构。

## 直接使用（Windows 64 位）

下载 [第 12 周 Windows 试用包](https://github.com/shen-ba-2005/shujuku/releases/download/v0.12.0/shujuku-week12-windows-x64.zip)，或查看 [v0.12.0 发布页](https://github.com/shen-ba-2005/shujuku/releases/tag/v0.12.0)。

GitHub 的 [v0.8.1 历史发布](https://github.com/shen-ba-2005/shujuku/releases/tag/v0.8.1) 对应第 8 周。

1. 将应用包**全部解压**，不要在压缩包内直接运行。
2. 打开解压后的“屿账”文件夹，双击 **屿账.exe**。
3. 首次准备数据请稍候，完成后自动打开浏览器；也可点击启动窗口的“打开应用”。
4. 用完点击启动窗口的“退出应用”，等待窗口关闭。

不需要安装 Python、MySQL 或编写命令。请保留 exe 旁边的 `mysql` 文件夹；个人数据保存在 `%LOCALAPPDATA%\Shujuku\data`，升级应用文件时不会重新导入示例。关闭浏览器只关闭页面。

GitHub 的 **Code → Download ZIP** 下载的是源码。更详细的步骤见 [使用说明.txt](使用说明.txt)。

## 第 12 周检查材料

- [第 12 周系统实现汇报（PowerPoint，约 5 分钟）](docs/第12周-系统实现汇报.pptx)
- [第 12 周 PPT 逐页讲稿（Markdown）](docs/第12周-PPT逐页讲稿.md)
- [系统架构设计](docs/第12周-系统架构设计.md)、[基本表定义](docs/第12周-基本表定义.md)、[前后端主要实现技术](docs/第12周-前后端主要实现技术.md)

## 开发者运行（Windows PowerShell）

需要 Python 3.13、本机 MySQL 8.0.16+ 的 `mysqld` 在 PATH 中。当前开发机器为 MySQL 8.0.46。无需安装 Node 前端依赖。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-lock.txt
.\.venv\Scripts\python.exe scripts/dev.py init-db
.\.venv\Scripts\python.exe scripts/dev.py seed
.\.venv\Scripts\python.exe scripts/dev.py serve
```

打开 <http://127.0.0.1:5173>，API 文档 <http://127.0.0.1:8000/docs>。

从第 8 周开发库升级时，在 `init-db` 后运行 `scripts/dev.py migrate`，成功后再运行 `serve`。之后只需 `init-db` 和 `serve`。**seed 只用于空开发库**，遇到已有表会拒绝，不覆盖数据。桌面 EXE 在启动时会自动升级。初始化数据位于 `.runtime/mysql/`，密码配置位于 `.runtime/db.json`，均不提交 Git。不要删除数据目录来解决普通启动问题，先检查日志。

停止本项目进程：

```powershell
.\.venv\Scripts\python.exe scripts/dev.py stop
```

停止命令核对进程命令行和项目数据目录内记录的 MySQL server UUID，只停止本项目拥有的实例。现有 MySQL80（3306）及 PostgreSQL 服务不受影响。

## 当前可用功能

- 支付方式新增/查询/误建删除；订阅新增/查询/修改/误建删除。
- 仪表盘：月实际支出、活跃订阅、月折算金额、闲置续费资产数。
- 扣费日历及点击明细、分类支出、预算进度、资产闲置饼图、未完成提醒。
- 全部展示查询真实 MySQL；无图表模拟数据。初始月 2026-11，演示基准日 2026-11-10。
- 模拟日期、续费提醒扫描、模拟续费和扣费流水、超预算告警、取消事务。
- 资产新增及使用记录、预算设置、提醒完成、月报和流水。月报由存储过程返回支付方式、服务类型与闲置资产统计。
- 八张表、两个触发器、一个存储过程、显式取消事务，以及 JOIN/GROUP BY/EXISTS 原生查询。

试用版只做本地模拟，不接入真实支付、登录或凭据托管，也没有常驻定时任务。第 15 周正式报告和提交包随后整理。

## 验证

第 12 周验收创建独立数据目录和 MySQL 实例；在应用端口 `8000`、`5173` 空闲且本机装有 Chrome 时运行：

```powershell
.\.venv\Scripts\python.exe tests/verify_week12.py
```

浏览器验收需要本机 Chrome（当前脚本使用 Playwright 的 chrome channel）。没有 Chrome 时，可安装兼容 Chromium 并相应调整启动设置。依赖已经包含在 lock 中。

证据：[第12周联调](docs/evidence/week12-integration.json)、[EXE 验收](docs/evidence/week12-launcher-exe.json)、[月报截图](docs/evidence/week12-monthly.png)。第 8 周的证据见 [历史验收记录](docs/第8周验收记录.md)。

## 文件导航

```text
backend/           FastAPI 接口，显式原生 SQL
frontend/          页面、样式及接口调用，无外部 CDN
database/          建表、种子数据、代表性查询
scripts/dev.py     独立 MySQL 初始化、启动/停止、导入
desktop_runtime.py 应用版数据库与服务生命周期
desktop_window.py  原生 Windows 启动与退出窗口
launch_entry.py    应用版打包入口
launcher.spec      EXE 构建配置
package_release.ps1 构建和组装本地发布目录
scripts/package_archive.py 制作干净的用户下载包及校验文件
tests/             真实 MySQL/HTTP/浏览器验收
docs/              需求、DFD、E-R、3NF、架构、方案和证据
AGENTS.md          长期总体约束
任务交接.md        接手入口
```

三角色责任和实际贡献分别记录在 [协作记录](docs/协作记录.md)，A/B/C 为组织标签，不伪造三位成员的参与历史。

开发者可以用 `package_release.ps1` 构建本地发布目录，再运行 `scripts/package_archive.py` 生成试用 ZIP。EXE、MySQL 运行文件和本地数据不纳入 Git，校验摘要见 [第12周 Windows 包清单](docs/evidence/week12-windows-package.json)。
