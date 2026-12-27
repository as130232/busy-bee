package worker

import (
	"context"
	"time"
)

// RunAudioSweep 在服務啟動時補清一次，讓縮至零後到期的音檔能在下次啟動處理。
func RunAudioSweep(ctx context.Context, sweep func(context.Context)) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for ctx.Err() == nil {
		sweep(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
