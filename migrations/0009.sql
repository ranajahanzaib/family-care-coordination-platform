CREATE TRIGGER notification_created AFTER INSERT ON notifications WHEN NEW.created='' BEGIN
 UPDATE notifications SET created=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id;
END;
