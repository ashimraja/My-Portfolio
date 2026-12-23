import { MotionConfig } from 'framer-motion'
import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { PageTransition } from '@/components/animations/PageTransition'
import { ScrollProgress } from '@/components/animations/ScrollProgress'
import { Navbar } from '@/components/navigation/Navbar'
import { Cursor } from '@/components/ui/Cursor'
import { IntroLoader } from '@/components/ui/IntroLoader'
import { useSmoothScroll } from '@/hooks/useSmoothScroll'
import { listenForClicks, track } from '@/lib/analytics'
import Home from '@/pages/Home/Home'

// Route-level code splitting: only Home is in the entry chunk.
const loadProject = () => import('@/pages/Project/ProjectPage')
const loadAfterHours = () => import('@/pages/AfterHours/AfterHours')
const ProjectPage = lazy(loadProject)
const AfterHours = lazy(loadAfterHours)
const BlogIndex = lazy(() => import('@/pages/Blog/BlogIndexPage'))
const BlogPost = lazy(() => import('@/pages/Blog/BlogPostPage'))
const ResearchIndex = lazy(() => import('@/pages/Research/ResearchIndexPage'))
const ResearchPaperPage = lazy(() => import('@/pages/Research/ResearchPaperPage'))
const Admin = lazy(() => import('@/pages/Admin/AdminPage'))

export default function App() {
  useSmoothScroll()
  const { pathname } = useLocation()
  const isAdmin = pathname.startsWith('/admin')
  useEffect(() => { track('pageview') }, [pathname])
  useEffect(() => listenForClicks(), [])
  // Fetch the pages people open next once the first one has settled, so they slide in with their content instead of blank.
  useEffect(() => {
    if (isAdmin) return
    const t = setTimeout(() => { loadAfterHours().catch(() => {}); loadProject().catch(() => {}) }, 2500)
    return () => clearTimeout(t)
  }, [isAdmin])
  return (
    <MotionConfig reducedMotion="user">
      <ScrollProgress />
      {!isAdmin && <Cursor />}
      {!isAdmin && <IntroLoader />}
      <Navbar />
      <PageTransition>
        {(location) => (
          <Suspense fallback={<div className="min-h-screen" />}>
            <Routes location={location}>
              <Route path="/" element={<main id="main"><Home /></main>} />
              <Route path="/work/:slug" element={<main id="main"><ProjectPage /></main>} />
              <Route path="/blog" element={<BlogIndex />} />
              <Route path="/blog/:slug" element={<main id="main"><BlogPost /></main>} />
              <Route path="/research" element={<ResearchIndex />} />
              <Route path="/research/:slug" element={<main id="main"><ResearchPaperPage /></main>} />
              <Route path="/after-hours" element={<AfterHours />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </Suspense>
        )}
      </PageTransition>
    </MotionConfig>
  )
}
