-- name: RecordGeneration :exec
INSERT INTO generation_usage (user_id,month_key,model,requests,input_tokens,output_tokens)
VALUES ($1,$2,$3,1,$4,$5)
ON CONFLICT (user_id,month_key,model) DO UPDATE SET
 requests=generation_usage.requests+1,
 input_tokens=generation_usage.input_tokens+EXCLUDED.input_tokens,
 output_tokens=generation_usage.output_tokens+EXCLUDED.output_tokens;

-- name: ListGeneration :many
SELECT model,requests,input_tokens,output_tokens FROM generation_usage
WHERE user_id=$1 AND month_key=$2 ORDER BY model;
