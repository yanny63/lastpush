import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { IconEye, IconEyeOff, IconLock, IconMail, IconUser } from "@tabler/icons-react"
import { Link } from "react-router-dom"
import '../../css/login.css'
import { login } from "../../utils/utils"
import useUser from "../../contexts/userContext"
import { useNavigate } from "react-router-dom"
import { Google } from "./register" 

export default function Login() {
  const { getUser } = useUser()
  const navigate = useNavigate()

  type AuthType = "username" | "email" | "google"
  type IdentifierType = "email" | "username"
  type Identifier = {
    identifier: string
    type: IdentifierType
  }

  const [ chosenType, setChosenType ] = useState<AuthType>('username')

  const [ username, setUsername ] = useState<string>('')
  const [ email, setEmail ] = useState<string>('')
  const [ password, setPassword ] = useState<string>('')
  const [ passwordShown, setPasswordShown ] = useState(false)
  const [ rememberMe, setRememberMe ] = useState(true)
  const [ error, setError ] = useState('')
  const [ noUsername, setNoUsername ] = useState(false)
  const [ noEmail, setNoEmail ] = useState(false)

  function setErr(error: Error) {
    setError(error.message)
  }

  async function handleLogin(e: React.SubmitEvent, data: Identifier) {
    e.preventDefault()
    setNoEmail(false)
    setNoUsername(false)
    if (!data.identifier || data.identifier.length === 0) {
      setErr(new Error("Podaj dane logowania"))
      if (data.type === "email") {
        setNoEmail(true)
      }
      if (data.type === "username") {
        setNoUsername(true)
      }
      return
    } 

    try {
      await login(data.identifier, password, getUser)
      navigate("/")
    } catch (err) {
      if (err instanceof Error) {
        setErr(err)
      }
    }
  }

  return (
    <div className="login-container">
      <div className="login-left">
        <header className="login-header">
          <div className="register-user">
            <IconUser stroke={2} width={32} height={32} />
          </div>
          <h2>Wróć do swojej formy</h2>
          <p>Zaloguj się, sprawdź swój plan i zrób kolejny krok do celu</p>
        </header>
        <div className="register-type">
          <div className="type" onClick={() => (setChosenType("username"))}>
            { chosenType === "username" &&
            <motion.div className="type-background" layoutId="type-bg" transition={{ type: 'spring' , stiffness: 800, damping: 80 }}/>}
            <span className="type-text"><IconUser stroke={2} width={22} height={22} color="var(--color-blue)" /><span>Nazwą</span></span>
          </div>
          <div className="type" onClick={() => (setChosenType("email"))}>
            { chosenType === "email" &&
            <motion.div className="type-background" layoutId="type-bg" transition={{ type: 'spring' , stiffness: 800, damping: 80 }}/>}
            <span className="type-text"><IconMail width={22} height={22} stroke={2} color="var(--accent-blue)" /><span>Emailem</span></span>
          </div>
          <div className="type" onClick={() => (setChosenType("google"))}>
            { chosenType === "google" &&
            <motion.div className="type-background" layoutId="type-bg" transition={{ type: 'spring', stiffness: 800, damping: 80 }}/>}
            <span className="type-text"><Google w={20} h={20} /><span>Googlem</span></span>
          </div>
        </div>

        <div className="login">
          <AnimatePresence mode="wait">
            { chosenType === 'username' ? 
            <motion.form onSubmit={(e) => {handleLogin(e, { identifier: username, type:  "username" })}} key={'username'} className="login-form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }}>
              <div className="input-border">
                <span className="input-placeholder">
                  <IconUser stroke={2} />
                  <span>Nazwa Użytkownika</span>  
                </span>
                <input className={noUsername ? "form-input login-error" : "form-input"} type="text" id="username" placeholder="" value={username} onChange={(e) => {setUsername(e.target.value)}} />
              </div>
              <div className="input-border">
                <span className="input-placeholder">
                  <IconLock stroke={2} />
                  <span>Hasło</span>  
                </span>
                <input type={passwordShown ? 'text' : 'password'} id="password" placeholder="" className="form-input" value={password} onChange={(e) => {setPassword(e.target.value)}} required />
                { passwordShown ? <IconEyeOff stroke={2} className="password-icon" onClick={() => (setPasswordShown(false))} /> 
                  : <IconEye stroke={2} className="password-icon" onClick={() => (setPasswordShown(true))} /> }
                </div>
                { error && <p className="error">{ error }</p> }
                <div className="login-buttons">
                  <div className="remember-me-container">
                    <label className="remember-me">
                      <span>Zapamiętaj mnie</span>
                      <span className="checkbox"></span>
                      <input type="checkbox" id="remember-me" checked={rememberMe} onChange={(e) => {setRememberMe(e.target.checked)}} />
                    </label>
                  </div>
                  <Link to={'/reset'} className="reset-password">Zresetuj hasło</Link>
                  <button type="submit" className="login-button">
                    <span>Zaloguj się</span>
                  </button>
                </div>
            </motion.form>
            : chosenType === 'email' ? 
            <motion.form onSubmit={(e) => handleLogin(e, { identifier: email, type: "email" })} key={'email'} className="login-form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }}>
              <div className="input-border">
                <span className="input-placeholder">
                  <IconMail stroke={2} />
                  <span>Email</span>  
                </span>
                <input type="email" id="email" placeholder="" className={noEmail ? "form-input login-error" : "form-input"} value={email} onChange={(e) => {setEmail(e.target.value)}} />
              </div>
              <div className="input-border">
                <span className="input-placeholder">
                  <IconLock stroke={2} />
                  <span>Hasło</span>  
                </span>
                <input type={passwordShown ? 'text' : 'password'} id="password" placeholder="" className="form-input" value={password} onChange={(e) => {setPassword(e.target.value)}} required />
                { passwordShown ? <IconEyeOff stroke={2} className="password-icon" onClick={() => (setPasswordShown(false))} /> 
                  : <IconEye stroke={2} className="password-icon" onClick={() => (setPasswordShown(true))} /> }
                </div>
                { error && <p className="error">{ error }</p> }
                <div className="login-buttons">
                  <div className="remember-me-container">
                    <label className="remember-me">
                      <span>Zapamiętaj mnie</span>
                      <span className="checkbox"></span>
                      <input type="checkbox" id="remember-me" checked={rememberMe} onChange={(e) => {setRememberMe(e.target.checked)}} />
                    </label>
                  </div>
                  <Link to={'/reset'} className="reset-password">Zresetuj hasło</Link>
                  <button className="login-button" type="submit">
                    <span>Zaloguj się</span>
                  </button>
                </div>
            </motion.form> :
            <motion.div key={'google'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }}>
              <div className="google">
                <div className="continue-google">
                  <Google />
                  <span>Kontynuuj z google</span>
                </div>
              </div>
            </motion.div>}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}