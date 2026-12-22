import WeeklyGoal from "./weeklyGoal"
import { IconDots, IconPlus, IconQuestionMark, IconUser, IconUserCheck, IconX } from "@tabler/icons-react";
import useUser from "../contexts/userContext";
import "../css/profile.css"
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import DrawSVGPlugin from "gsap/DrawSVGPlugin";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getProfile, type TypeProfile, friend, unfriend } from "../utils/utils";
import { AnimatePresence, motion } from "framer-motion";
import * as Dialog from "@radix-ui/react-dialog"

gsap.registerPlugin(DrawSVGPlugin)

function useMedia(query: string) {
  const [ matches, setMatches ] = useState(false)
  useEffect(() => {
    const media =  window.matchMedia(query)

    const update = () => setMatches(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [query])
  return matches
}

export default function Profile() {
  const { user } = useUser()
  const { id } = useParams()

  const avatarRef = useRef<SVGSVGElement | null>(null)

  function Avatar() {
    if (!user?.avatar) {
      return <IconUser stroke={2} height={80} width={80} ref={avatarRef}/>
    } else {
      return <img src={`http://192.168.1.33:8000/uploads/${user.avatar}`} alt="Zdjęcie profilowe" />
    }
  }

  useGSAP(() => {
    if (avatarRef.current) {
      gsap.from(avatarRef.current.querySelectorAll("path, circle"), {
        drawSVG: 0,
        duration: 0.8,
        stagger: 0.12
      })
    }
  })

  const [ showFriendActions, setShowFriendActions ] = useState(false)
  const [ isRemovingFriend, setIsRemovingFriend ] = useState(false)
  const [ isUser, setIsUser ] = useState(false)
  const [ profile, setProfile ] = useState<TypeProfile | null>(null)
  const [ aboutMe, setAboutMe ] = useState<string | null>(null)
  const [ editingAboutMe, setEditingAboutMe ] = useState(false)
  useEffect(() => {
    if (!id) {
      setProfile(null)
      return
    }
    try {
      const getInfo = async () => {
        const p : TypeProfile =  await getProfile(id)
        setProfile(p)
      }
      getInfo()
    } catch (err) {
      console.error(err)
    }
    if (!user) {
      setIsUser(false) 
      return
    }
    setIsUser(user.id === id)
  }, [user, id])

  const isMedia = useMedia('(max-width: 768px)')

  const friendActionsRef = useRef<HTMLDivElement | null>(null)
  const toggleActionsRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!showFriendActions) return
    
    function windowClick(e: MouseEvent) {
      if (friendActionsRef.current?.contains(e.target as Node)) return
      if (toggleActionsRef.current?.contains(e.target as Node)) return
      setShowFriendActions(false)
    }

    window.addEventListener("click", windowClick)

    return () => window.removeEventListener("click", windowClick)
  }, [showFriendActions])

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (editingAboutMe) {
          setEditingAboutMe(false)
        }
      } 
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  type Error = { id: number; message: string }

  const [ errors, setErrors ] = useState<Error[]>([])

  function showError(message: string) {
    const id = Date.now() + Math.random() * 50
    
    setErrors(prev => [...prev, {id, message}])
    setTimeout(() => {
      setErrors(prev => prev.filter(error => error.id !== id))
    }, 3000)
  }

  async function addFriend() {
    if (user && user.id === id) return
    if (!id) return
    try {
      await friend(id)
    } catch (err) {
      if (err instanceof Error) showError(err.message)
    }
  }

  async function removeFriend() {
    if (user && user.id === id) return
    if (!id) return
    try {
      await unfriend(id)
    } catch {
      showError("Wystąpił błąd podczas usuwania znajomego")
    }
  }

  if (!profile) {
    return (
      <div className="profile-container">
        <div className="profile-background"></div>
        <div className="profile-not-found-container">
          <div className="profile-not-found-inner">
            <div className="profile-not-found-image">
              <IconQuestionMark className="question-mark" height={60} width={60} stroke={2} />
              <Avatar />
            </div>
            <div className="profile-not-found">
              <h1>Nie znaleźliśmy tego profilu</h1>
              <p>Profil nie istnieje bądź został usunięty</p>
              <button className="profile-not-found-search">
                Wróć do wyszukiwania
              </button>
              <Link to={"/"} className="profile-not-found-home">Wróć na stronę główną</Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="profile-container">
      <div className="profile-errors">
        { errors.map((error) => (
          <div key={error.id} className="error" onClick={() => {setErrors(prev => prev.filter(err => err.id !== error.id))}}>
            { error.message }
          </div>
        ))}
      </div>
      <div className="profile-background"></div>
      <div className="profile">
        <div className="profile-top">
          <div className="profile-avatar">
            <Avatar />
          </div>
          <div className="user-info">
            <h1>{ profile.username }</h1>
            <p className="profile-info-p">
              <span className="user-tag">
                @{ profile.username }
              </span>
              <span className="dot"></span>
              <span className="">
                { profile.friends_count } znajomych
              </span>
            </p>
          </div>
          <div className="profile-manage-container">
            <AnimatePresence>
              { showFriendActions &&
              <motion.div ref={friendActionsRef} className="friend-actions" initial={ isMedia ? { transform: 'translateY(100px)', opacity: 0 } : { opacity: 0 }} 
              animate={isMedia ? { transform: 'translateY(0)', opacity: 1 } : { opacity: 1 }} exit={isMedia ? { transform: 'translateY(100px)', opacity: 0 } : { opacity: 0 }} transition={{ duration: 0.2, type: "spring", stiffness: 80, damping: 20 }}>
                <button className="friend-action">Zaobserwuj</button>
                <button className="friend-action">Dodaj do ulubionych</button>
                <button className="friend-action" onClick={removeFriend}>Usuń znajomego</button>
              </motion.div>}
            </AnimatePresence>
            <div className="profile-manage">
              { user?.id === id ? 
              <>
                <button className="add-friend">Edytuj profil</button>
              </> :
              <>
                { profile.is_friend ? 
                <button ref={toggleActionsRef} className="add-friend are-friends" onClick={() => {setShowFriendActions(true)}}>
                  <IconUserCheck stroke={2} />
                  <span>Znajomi</span>
                </button> :
                <button className="add-friend" onClick={addFriend}>
                  Dodaj do znajomych
                </button> }
              </>
              }
              <button className="user-manage">
                <IconDots stroke={2} />
              </button>
            </div>
          </div>
        </div>
        <div className="profile-center">
          <div className="user-stats-container">
            <div className="user-stats">
              <div className="stat">
                <h2>48</h2>
                <p>treningów</p>
              </div>
              <div className="stat">
                <h2>12h</h2>
                <p>w tym miesiącu</p>
              </div>
              <div className="stat">
                <h2>7</h2>
                <p>Dni serii</p>
              </div>
            </div>
            <div className="profile-recent-activity">
              <h3>Ostatnia aktywność</h3>
              <div className="profile-activity">
                <div className="activity">
                  <div className="activity-icon"></div>
                  <div className="activity-info-container">
                    <p className="activity-name">Push - klata bary</p>
                    <p className="activity-info">
                      <span>dzisiaj</span>
                      <span className="dot"></span>
                      <span>58 min</span>
                      <span className="dot"></span>
                      <span>5 ćwiczeń</span>
                    </p>
                  </div>
                </div>
                <div className="line"></div>
                <div className="activity">
                  <div className="activity-icon"></div>
                  <div className="activity-info-container">
                    <p className="activity-name">Push - klata bary</p>
                    <p className="activity-info">
                      <span>dzisiaj</span>
                      <span className="dot"></span>
                      <span>58 min</span>
                      <span className="dot"></span>
                      <span>5 ćwiczeń</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="profile-center-right">
            {user && user.id === id && <WeeklyGoal key={user.id} />}
            <div className="user-about">
              <h2>O mnie</h2>
              <p>
                { !aboutMe && 
                <> 
                  <IconUser stroke={2} />
                  <span>Brak opisu profilu</span>
                </>
                }

              </p>
              { (!aboutMe && user?.id === id) && 
              <>
                <button className="add-description" onClick={() => {setEditingAboutMe(true)}}>Dodaj opis <IconPlus stroke={2} width={16} height={16} /></button>
              </>}
            </div>
          </div>
          </div>
      </div>
      <Dialog.Root open={editingAboutMe}>
        <AnimatePresence>
          {editingAboutMe &&
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="d-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}></motion.div>
            </Dialog.Overlay>
            <div className="dialog-wrapper">
              <Dialog.Content>
                <motion.div className="dialog-c" initial={{ transform: "scale(0.95)", opacity: 0 }} animate={{ transform: "scale(0.95)", opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                  <header>
                    <h2>Ustaw swój opis</h2>
                    <Dialog.Close onClick={() => {setEditingAboutMe(false)}}>
                      <IconX stroke={2} />
                    </Dialog.Close>
                  </header>
                  <textarea id="about-me"></textarea>
                  <button className="save-description">Zapisz</button>
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>}
        </AnimatePresence>
      </Dialog.Root>
    </div>
  )
}