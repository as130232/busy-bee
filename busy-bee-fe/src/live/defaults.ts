// 即時會議的實際依賴組裝（瀏覽器 API、後端 API、IndexedDB）；測試以假物件注入 LiveSession。
import {
  addMeetingContextFile,
  addMeetingContextText,
  askLive,
  completeUpload,
  deleteMeeting,
  finishLive,
  getLiveToken,
  getMeeting,
  sendLiveHeartbeat,
  startLiveMeeting,
  updateLiveNotes,
} from '../services/api/client'
import { assistMeeting, assistMeetingStream } from '../services/assist'
import { auth } from '../services/firebase'
import { putWithProgress } from '../services/upload'
import { MeetTabSource, startMixedRecorder, startPcmCapture } from './audio'
import { RecordingStore } from './recordingStore'
import type { RecoveryDeps } from './recovery'
import type { SessionDeps } from './session'
import { LiveTranscriber } from './transcriber'

/** 所有操作綁定開始時的帳號。取得 token 的途中切換帳號，也不繼續處理。 */
async function tokenFor(ownerId: string): Promise<string> {
  const user = auth.currentUser
  if (!ownerId || user?.uid !== ownerId) throw new Error('登入帳號已變更，請重新開啟會議')
  const token = await user.getIdToken()
  if (auth.currentUser?.uid !== ownerId) throw new Error('登入帳號已變更，請重新開啟會議')
  return token
}

export const recordingStore = new RecordingStore('busybee-live', {
  ownerId: () => auth.currentUser?.uid,
  verifyLegacy: async (ownerId, meetingId) => {
    const { meeting } = await getMeeting(await tokenFor(ownerId), meetingId)
    return meeting.id === meetingId
  },
})

export function defaultSessionDeps(): SessionDeps {
  const ownerId = auth.currentUser?.uid ?? ''
  return {
    ownerId,
    getIdToken: () => tokenFor(ownerId),
    api: {
      startLiveMeeting,
      getLiveToken,
      sendLiveHeartbeat,
      updateLiveNotes,
      askLive,
      deleteMeeting,
      finishLive,
      completeUpload,
      addMeetingContextText,
      addMeetingContextFile,
    },
    assist: (id, mode, text, options) => assistMeeting(id, mode, text, undefined, options),
    assistStream: assistMeetingStream,
    createSource: (mode, includeMic, systemAudio) => new MeetTabSource(mode, includeMic, systemAudio),
    startPcm: startPcmCapture,
    startRecorder: startMixedRecorder,
    createTranscriber: (opts) => new LiveTranscriber(opts),
    store: recordingStore,
    upload: putWithProgress,
  }
}

export function defaultRecoveryDeps(): RecoveryDeps {
  const ownerId = auth.currentUser?.uid ?? ''
  return {
    ownerId,
    getIdToken: () => tokenFor(ownerId),
    store: recordingStore,
    api: { finishLive, completeUpload, deleteMeeting },
    upload: putWithProgress,
  }
}
