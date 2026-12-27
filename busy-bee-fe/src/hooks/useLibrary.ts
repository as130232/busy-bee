import { useCallback, useEffect, useState } from 'react'

import { getLibrary, type Library } from '../services/api/client'
import { useApiCall } from './useApiCall'

export function useLibrary() {
  const call = useApiCall()
  const [library, setLibrary] = useState<Library>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision((v) => v + 1), [])
  useEffect(() => {
    let active = true
    setError('')
    call(getLibrary)
      .then((l) => { if (active) setLibrary(l) })
      .catch(() => { if (active) setError('讀取個人知識庫失敗') })
    return () => { active = false }
  }, [call, revision])
  return { library, setLibrary, error, reload }
}
