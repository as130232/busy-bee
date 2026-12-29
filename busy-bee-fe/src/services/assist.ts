import { requestAssist, requestAssistStream, type AssistInput } from './api/client'
import { getIdToken } from './token'

export type ReplyOptions = Pick<AssistInput, 'replyLang' | 'tone'>

export async function assistMeeting(meetingId: string, mode: AssistInput['mode'], text: string, instruction?: string, reply?: ReplyOptions) {
  const result = await requestAssist(await getIdToken(), meetingId, { mode, text, instruction, ...reply })
  return result.text
}

/** 即時建議串流：每收到一段文字就呼叫 onChunk。 */
export async function assistMeetingStream(meetingId: string, mode: AssistInput['mode'], text: string, reply: ReplyOptions | undefined, onChunk: (t: string) => void) {
  return requestAssistStream(await getIdToken(), meetingId, { mode, text, ...reply }, onChunk)
}
