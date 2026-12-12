import { useEffect, useState } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { RouteBar } from '@/components/Loader'
import ErrorBoundary from '@/components/ErrorBoundary'
import '@/lib/installPrompt'
import '@/styles/globals.css'

export default function App({ Component, pageProps }) {
  // Orange bar across the top while moving to another screen (not for
  // in-page address updates such as report filters).
  const router = useRouter()
  const [moving, setMoving] = useState(false)
  useEffect(() => {
    const start = (url, { shallow } = {}) => { if (!shallow) setMoving(true) }
    const done = () => setMoving(false)
    router.events.on('routeChangeStart', start)
    router.events.on('routeChangeComplete', done)
    router.events.on('routeChangeError', done)
    return () => {
      router.events.off('routeChangeStart', start)
      router.events.off('routeChangeComplete', done)
      router.events.off('routeChangeError', done)
    }
  }, [router.events])

  // Register the service worker (installable app + offline page). Skipped in
  // development so it never serves a stale page while coding.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js').catch(err => console.warn('[pos] service worker', err))
  }, [])

  return (
    <>
      <Head>
        <title>UGs Kitchen POS</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="icon" href="/icon-192.png" />
        <link rel="preload" as="image" href="/logo-ugs.jpeg" />
      </Head>
      <RouteBar active={moving} />
      <ErrorBoundary>
        <Component {...pageProps} />
      </ErrorBoundary>
    </>
  )
}
