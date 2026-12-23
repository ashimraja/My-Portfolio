import { ArrowLeft } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { RevealText } from '@/components/animations/RevealText'
import { PostList } from '@/components/blog/PostList'
import { Footer } from '@/components/layout/Footer'
import { useContent } from '@/content/ContentProvider'
import { useSeo } from '@/hooks/useSeo'
import { sortedPosts } from '@/lib/blog'

export default function BlogIndexPage() {
  const { ready } = useContent()
  const { intro, items } = useContent().content.blog
  useSeo('Blog', intro.title, '/blog')
  if (!items.length) return ready ? <Navigate to="/" replace /> : <div className="min-h-screen" /> // the saved content may still be on its way: only redirect once it is in
  return (
    <>
      <main id="main">
        <header className="container-x pt-36 md:pt-44">
          <Link to="/" className="t-label mb-10 inline-flex items-center gap-2 hover:!text-accent" data-cursor="hover"><ArrowLeft size={14} aria-hidden /> Home</Link>
          <p className="t-label mb-6">{intro.kicker}</p>
          <RevealText as="h1" lines={intro.title} className="t-display t-xl max-w-[16ch]" immediate delay={0.9} />
        </header>
        <div className="container-x mt-14 pb-24 md:mt-20 md:pb-32">
          <PostList posts={sortedPosts(items)} />
        </div>
      </main>
      <Footer />
    </>
  )
}
