import { useEffect } from 'react'
import { useRouter } from 'next/router'
import Loader from '@/components/Loader'

// The Module 2 kitchen screen grew into /store (warehouse and kitchens).
export default function Kitchen() {
  const router = useRouter()
  useEffect(() => { router.replace('/store') }, [router])
  return <Loader full />
}
