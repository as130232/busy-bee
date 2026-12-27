import { requestAssist, type AssistInput } from './api/client'
import { getIdToken } from './token'

export async function assistMeeting(meetingId: string, mode: AssistInput['mode'], text: string, instruction?: string) {
  const result = await requestAssist(await getIdToken(), meetingId, { mode, text, instruction })
  return result.text
}
