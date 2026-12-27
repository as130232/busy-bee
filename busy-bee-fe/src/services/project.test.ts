import { expect, it } from 'vitest'
import { prepareMeeting, upsertTerm } from './project'

it('只保留最近五場資料，有限制歷史長度', () => {
  expect(prepareMeeting([])).toEqual([])
  const entries = Array.from({ length: 6 }, (_, i) => ({
    meetingId: String(i), date: new Date().toISOString(), title: '會議' + i,
    summary: '摘要', sections: [], pending: ['待辦' + i],
  }))
  const text = prepareMeeting(entries)[0].text
  expect(text).toContain('待辦4')
  expect(text).not.toContain('會議5')
  entries[0].summary = '長'.repeat(11000)
  expect(prepareMeeting(entries)[0].text.length).toBeLessThanOrEqual(10000)
})

it('相同詞彙忽略大小寫，更新常見錯字', () => {
  expect(upsertTerm([{ word: 'api', alias: '' }], { word: 'API', alias: 'APP' }))
    .toEqual([{ word: 'API', alias: 'APP' }])
})
