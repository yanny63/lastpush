import { useRef, useEffect, lazy, useState } from "react"
import { motion } from "motion/react"
const Home = lazy(() => import("./components/home"))
const Nav = lazy(() => import("./components/nav"))
const LeftSideBar = lazy(() => import("./components/side_bar"))
const RightBar = lazy(() => import("./components/right_bar"))
const Login = lazy(() => import("./components/auth/login"))
const Register = lazy(() => import("./components/auth/register"))
import { Routes, Route, useLocation } from "react-router-dom"
import { ScrollToHash } from "./utils/scroll_hash"
const Profile = lazy(() => import("./components/profile"))
const Trening = lazy(() => import("./components/trening"))
const NewWorkout = lazy(() => import("./components/newWorkout"))
const WorkoutStart = lazy(() => import("./components/workoutStart"))
const Workout = lazy(() => import("./components/workout"))
import useUser from "./contexts/userContext"
import { setUpProfile } from "./utils/utils"
import { AuthGuard, GuestGuard } from "./router/authGuard"
import type { NotificationsState } from "./utils/types"

export default function App() {
  const navVisibleRef = useRef<boolean>(true)
  const lastScrollRef = useRef<number>(0)
  useEffect(() => {
    const handleScroll = () => {
      const sY = window.scrollY
      if (navVisibleRef.current && lastScrollRef.current - sY >= 10) {
        lastScrollRef.current = sY
        navVisibleRef.current = false
      }
      else if (!navVisibleRef.current && lastScrollRef.current - sY <= -10) {
        lastScrollRef.current = sY
        navVisibleRef.current = true
      }
    }

    window.addEventListener("scroll", handleScroll)
    return () => window.removeEventListener("scroll", handleScroll)
  }, [])

  const location = useLocation()
  const hideNav = location.pathname.startsWith("/profile/")

  const { getUser } = useUser()
  useEffect(() => {
    getUser().catch(console.error)
  }, [getUser])

  const [ notifications, setNotifications ] = useState<NotificationsState>({ count: 0, notifications: new Map<string, string>()})

  useEffect(() => {
    const ns = new Map<string, string>()
    let n = 0
    if (setUpProfile()) {
      n++
      ns.set("set_up_profile", "Wygląda na to, że Twój profil nie jest jeszcze kompletny. ")
    }
    setNotifications({ count: n, notifications: ns })
  }, [])

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }} className="app-container">
      <ScrollToHash />
      { !hideNav && <Nav navVisibleRef={navVisibleRef} notifications={{ notifications, setNotifications }}/> }
      <div className="app-body">
        <LeftSideBar />
        <main className="main-content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route element={<GuestGuard />}>
              <Route path="/register" element={<Register />} />
            </Route>
            <Route element={<GuestGuard />}>
              <Route path="/login" element={<Login />} />
            </Route>
            <Route path="/profile/:id" element={<Profile />} />
            <Route element={<AuthGuard />}>
              <Route path="/trening" element={<Trening />} />
            </Route>
            <Route element={<AuthGuard />}>
              <Route path="/newWorkout" element={<NewWorkout />} />
            </Route>
            <Route element={<AuthGuard />}>
              <Route path="/workout/:id/start" element={<WorkoutStart />} />
            </Route>
            <Route element={<AuthGuard />}>
              <Route path="/workout/:id/session/:session" element={<Workout />} />
            </Route>
          </Routes>
        </main>
        <RightBar notifications={notifications} setNotifications={setNotifications} />
      </div>
    </motion.div>
  )
}