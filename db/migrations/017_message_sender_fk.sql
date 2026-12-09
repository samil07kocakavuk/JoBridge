ALTER TABLE messages
  ADD CONSTRAINT fk_message_sender
  FOREIGN KEY (sender_id) REFERENCES users (id) ON DELETE CASCADE;
