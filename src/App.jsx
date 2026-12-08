import { Routes, Route, useLocation } from 'react-router-dom'
import { lazy, Suspense, useEffect } from 'react'
import Header from './components/Header.jsx'
import Footer from './components/Footer.jsx'
import Home from './pages/Home.jsx'
import About from './pages/About.jsx'
import History from './pages/History.jsx'
import Projects from './pages/Projects.jsx'
import ProjectDetail from './pages/ProjectDetail.jsx'
import Gallery from './pages/Gallery.jsx'
import Store from './pages/Store.jsx'
import Cart from './pages/Cart.jsx'
import Membership from './pages/Membership.jsx'
import FuneralCover from './pages/FuneralCover.jsx'
import Contact from './pages/Contact.jsx'
import News from './pages/News.jsx'
import NewsArticle from './pages/NewsArticle.jsx'
import Leadership from './pages/Leadership.jsx'
import UpdateDetails from './pages/UpdateDetails.jsx'
import Privacy from './pages/Privacy.jsx'
import Cohorts from './pages/Cohorts.jsx'
import Support from './pages/Support.jsx'
import Donate from './pages/Donate.jsx'
import Archives from './pages/Archives.jsx'
import ArchiveRecord from './pages/ArchiveRecord.jsx'
import Mwirians from './pages/Mwirians.jsx'
import NotFound from './pages/NotFound.jsx'
import MemberLogin from './pages/MemberLogin.jsx'
import Member from './pages/Member.jsx'
import MemberProfile from './pages/MemberProfile.jsx'
import MemberReset from './pages/MemberReset.jsx'
import Receipt from './pages/Receipt.jsx'
// Admin screens are large and only staff use them, so they load on demand instead of with every visit.
const AdminLogin = lazy(() => import('./pages/AdminLogin.jsx'))
const Admin = lazy(() => import('./pages/Admin.jsx'))
const AdminContent = lazy(() => import('./pages/AdminContent.jsx'))
const AdminActivity = lazy(() => import('./pages/AdminActivity.jsx'))
const AdminStock = lazy(() => import('./pages/AdminStock.jsx'))
import { useContent } from './lib/siteContent.js'
import { metaFor, titleFor, defaultDescription } from './lib/pageMeta.js'

function PageMeta() {
  const { pathname } = useLocation()
  const { news, projects, archives } = useContent()
  useEffect(() => {
    const m = metaFor(pathname, news, projects, archives)
    document.title = titleFor(pathname, m)
    const desc = document.querySelector('meta[name="description"]')
    if (desc) desc.setAttribute('content', m?.description || defaultDescription)
  }, [pathname, news, projects, archives])
  return null
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  return (
    <div className="min-h-screen flex flex-col">
      <ScrollToTop />
      <PageMeta />
      <Header />
      <main className="flex-1">
        <Suspense fallback={<div className="min-h-[50vh]" aria-busy="true" />}>
        <Routes>
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/admin/content" element={<AdminContent />} />
          <Route path="/admin/activity" element={<AdminActivity />} />
          <Route path="/admin/stock" element={<AdminStock />} />
          <Route path="/member/login" element={<MemberLogin />} />
          <Route path="/member/reset" element={<MemberReset />} />
          <Route path="/member" element={<Member />} />
          <Route path="/receipt/:id" element={<Receipt />} />
          <Route path="/member/profile" element={<MemberProfile />} />
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/history" element={<History />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:slug" element={<ProjectDetail />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/store" element={<Store />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/membership" element={<Membership />} />
          <Route path="/funeral-cover" element={<FuneralCover />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/news" element={<News />} />
          <Route path="/news/:slug" element={<NewsArticle />} />
          <Route path="/leadership" element={<Leadership />} />
          <Route path="/update-details" element={<UpdateDetails />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/cohorts" element={<Cohorts />} />
          <Route path="/support" element={<Support />} />
          <Route path="/donate" element={<Donate />} />
          <Route path="/archives" element={<Archives />} />
          <Route path="/archives/:slug" element={<ArchiveRecord />} />
          <Route path="/prominent-mwirians" element={<Mwirians />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </main>
      <Footer />
    </div>
  )
}
