ALTER TABLE subscription ADD COLUMN renewal_seq BIGINT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE subscription ADD COLUMN last_renewed_on DATE NULL;

DELIMITER //
CREATE TRIGGER trg_billing_budget AFTER INSERT ON billing_history FOR EACH ROW
BEGIN
  DECLARE owner_id BIGINT UNSIGNED;
  DECLARE first_day DATE;
  DECLARE budget_limit DECIMAL(10,2) DEFAULT NULL;
  DECLARE spending DECIMAL(38,2);
  IF NEW.event_type = 'CHARGE' THEN
    SELECT p.user_id INTO owner_id FROM subscription s
    JOIN payment_method p ON p.id=s.payment_id WHERE s.id=NEW.subscription_id;
    SET first_day=DATE_SUB(NEW.occurred_on, INTERVAL (DAY(NEW.occurred_on)-1) DAY);
    SET budget_limit=(SELECT amount FROM budget_control WHERE user_id=owner_id AND month_start=first_day);
    IF budget_limit IS NOT NULL THEN
      SELECT COALESCE(SUM(b.amount),0) INTO spending FROM billing_history b
      JOIN subscription s ON s.id=b.subscription_id JOIN payment_method p ON p.id=s.payment_id
      WHERE p.user_id=owner_id AND b.event_type='CHARGE' AND b.occurred_on>=first_day
        AND b.occurred_on<DATE_ADD(first_day, INTERVAL 1 MONTH);
      IF spending > budget_limit THEN
        INSERT INTO reminder(subscription_id,kind,message,due_on,dedup_key)
        VALUES (NEW.subscription_id,'budget',CONCAT('月支出 ',spending,' 元，已超过预算 ',budget_limit,' 元'),
                NEW.occurred_on,CONCAT('budget:',owner_id,':',DATE_FORMAT(first_day,'%Y-%m')))
        ON DUPLICATE KEY UPDATE id=reminder.id;
      END IF;
    END IF;
  END IF;
END//

CREATE TRIGGER trg_subscription_renewal AFTER UPDATE ON subscription FOR EACH ROW
BEGIN
  IF NEW.renewal_seq <> OLD.renewal_seq OR NOT (NEW.last_renewed_on <=> OLD.last_renewed_on) THEN
    IF NEW.renewal_seq <> OLD.renewal_seq + 1 OR NEW.status <> 'active' OR OLD.status <> 'active'
        OR NOT NEW.auto_renew OR NOT OLD.auto_renew OR NEW.last_renewed_on IS NULL
        OR NEW.last_renewed_on < OLD.next_billing_date OR NEW.next_billing_date <= OLD.next_billing_date THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid confirmed renewal';
    END IF;
    INSERT INTO billing_history(subscription_id,payment_id,event_type,amount,occurred_on,event_key)
    VALUES (NEW.id,NEW.payment_id,'CHARGE',NEW.amount,NEW.last_renewed_on,
            CONCAT('renew:',NEW.id,':',NEW.renewal_seq));
  END IF;
END//

CREATE PROCEDURE sp_monthly_summary(IN p_user_id BIGINT UNSIGNED, IN p_year INT,
                                   IN p_month INT, IN p_as_of DATE)
SQL SECURITY INVOKER READS SQL DATA
BEGIN
  DECLARE first_day DATE;
  DECLARE next_month DATE;
  IF p_year IS NULL OR p_year NOT BETWEEN 1900 AND 9998 OR p_month IS NULL
      OR p_month NOT BETWEEN 1 AND 12 OR p_as_of IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid summary date';
  END IF;
  SET first_day=STR_TO_DATE(CONCAT(p_year,'-',p_month,'-01'),'%Y-%m-%d');
  SET next_month=DATE_ADD(first_day, INTERVAL 1 MONTH);
  SELECT p.id AS payment_id,p.label,SUM(b.amount) AS total
  FROM billing_history b JOIN payment_method p ON p.id=b.payment_id
  WHERE p.user_id=p_user_id AND b.event_type='CHARGE'
    AND b.occurred_on>=first_day AND b.occurred_on<next_month
  GROUP BY p.id,p.label ORDER BY total DESC,p.id;

  SELECT s.category,SUM(b.amount) AS total
  FROM billing_history b JOIN subscription s ON s.id=b.subscription_id
  JOIN payment_method p ON p.id=s.payment_id
  WHERE p.user_id=p_user_id AND b.event_type='CHARGE'
    AND b.occurred_on>=first_day AND b.occurred_on<next_month
  GROUP BY s.category ORDER BY total DESC,s.category;

  SELECT a.id,a.name,s.name AS subscription_name,
         COALESCE(a.last_used_on,a.acquired_on) AS effective_last_used
  FROM digital_asset a JOIN subscription s ON s.id=a.subscription_id
  JOIN payment_method p ON p.id=s.payment_id
  WHERE p.user_id=p_user_id AND s.status='active' AND s.auto_renew=1
    AND COALESCE(a.last_used_on,a.acquired_on)<DATE_SUB(p_as_of, INTERVAL 3 MONTH)
  ORDER BY effective_last_used,a.id;
END//
DELIMITER ;
