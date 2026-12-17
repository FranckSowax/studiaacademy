import type { Metadata } from 'next'
import { getAppConfig } from '@/lib/config/app-config'
import { ActionsBoard } from '@/components/inbox/ActionsBoard'

export function generateMetadata(): Metadata {
  return { title: `Mes actions du jour — ${getAppConfig().brand.name}`, robots: { index: false } }
}

export default function ActionsPage() {
  return <ActionsBoard />
}
