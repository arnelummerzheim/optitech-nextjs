import Script from 'next/script'
import OnPageEditBridge from './OnPageEditBridge'
import { communicationInjectorUrl } from '@/lib/cmsPlatform'

export const dynamic  = 'force-dynamic'
export const revalidate = 0

export default function DraftLayout({ children }: { children: React.ReactNode }) {
  const cmsUrl = (
    process.env.NEXT_PUBLIC_CMS_URL ?? process.env.OPTIMIZELY_CMS_URL ?? ''
  ).replace(/\/$/, '')

  return (
    <>
      {cmsUrl && <Script src={communicationInjectorUrl(cmsUrl)} />}
      <OnPageEditBridge />
      {children}
    </>
  )
}
