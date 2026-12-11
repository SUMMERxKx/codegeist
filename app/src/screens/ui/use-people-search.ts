import { useEffect, useState } from 'react'
import type { Person } from '../../features/handover/find-people'
import type { ErrorCode } from '../../shared/errors'
import { callBackend } from './call-backend'

export type PersonOption = { label: string; value: string }

export const searchDelayMs = 400
const shortestQuery = 2

export type PeopleSearch = {
  options: PersonOption[]
  searching: boolean
  failed: ErrorCode | undefined
  search: (query: string) => void
}

export const usePeopleSearch = (toOptions: (people: Person[]) => PersonOption[]): PeopleSearch => {
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<PersonOption[]>([])
  const [searching, setSearching] = useState(false)
  const [failed, setFailed] = useState<ErrorCode | undefined>()

  useEffect(() => {
    if (query.trim().length < shortestQuery) {
      setOptions([])
      return
    }
    let current = true
    const timer = setTimeout(() => {
      setSearching(true)
      void callBackend<Person[]>('findPeople', { query }).then((answer) => {
        if (!current) return
        setSearching(false)
        setFailed(answer.ok ? undefined : answer.code)
        setOptions(answer.ok ? toOptions(answer.value) : [])
      })
    }, searchDelayMs)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query, toOptions])

  return { options, searching, failed, search: setQuery }
}
