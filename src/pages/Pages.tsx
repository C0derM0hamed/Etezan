import React from 'react'
import SchedulePage from './SchedulePage'
import HabitsPage from './HabitsPage'
import GoalsPage from './GoalsPage'
import AssistantPage from './AssistantPage'
import ProgressPage from './ProgressPage'
import SettingsPage from './SettingsPage'

export default function Pages({ page, date }: { page: string; date: string }) {
  switch (page) {
    case 'schedule':
      return <SchedulePage date={date} />
    case 'habits':
      return <HabitsPage date={date} />
    case 'goals':
      return <GoalsPage date={date} />
    case 'assistant':
      return <AssistantPage />
    case 'progress':
      return <ProgressPage date={date} />
    case 'settings':
      return <SettingsPage date={date} />
    default:
      return null
  }
}
