CREATE TABLE generation_usage (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month_key text NOT NULL,
    model text NOT NULL,
    requests bigint NOT NULL,
    input_tokens bigint NOT NULL,
    output_tokens bigint NOT NULL,
    PRIMARY KEY (user_id, month_key, model)
);
