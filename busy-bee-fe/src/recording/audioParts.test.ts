import { expect, it } from 'vitest'

import { AudioParts } from './audioParts'

it('模擬三小時每秒一個片段，跨批次組檔保留每段順序並限制持有的 Blob 數量', async () => {
  const audio = new AudioParts()
  const chunks = Array.from({ length: 3 * 3600 }, (_, n) => String(n) + ',')
  for (const chunk of chunks) audio.append(new Blob([chunk]))
  expect(audio.parts().length).toBeLessThan(250)
  expect(await new Blob(audio.parts()).text()).toBe(chunks.join(''))
})
