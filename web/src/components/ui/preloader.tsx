import { useEffect, useState } from 'react'
import { motion, useReducedMotion, type Variants } from 'motion/react'
import './preloader.css'

// Greeting sequence and curved reveal adapted from the supplied 21st.dev
// Preloader component by @info-mdshakeeb.
const words = ['Hello', 'Bonjour', 'Ciao', 'Olà', 'やあ', 'Hallå', 'Guten tag', 'হ্যালো']
const ease = [0.76, 0, 0.24, 1] as const
const textOpacity: Variants = {
  initial: { opacity: 0 },
  enter: { opacity: 0.75, transition: { duration: 1, delay: 0.2 } },
}
const slideUp: Variants = {
  initial: { y: '0%' },
  exit: { y: '-100%', transition: { duration: 0.8, ease, delay: 0.2 } },
}

interface PreloaderProps {
  onComplete: () => void
}

export default function Preloader({ onComplete }: PreloaderProps) {
  const [index, setIndex] = useState(0)
  const [isExiting, setIsExiting] = useState(false)
  const [dimension, setDimension] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    if (reducedMotion) {
      onComplete()
      return
    }

    // Advance only after the preceding greeting has rendered, even on a slow device.
    if (isExiting) return
    const last = index === words.length - 1
    const timer = window.setTimeout(() => {
      if (last) setIsExiting(true)
      else setIndex((current) => current + 1)
    }, index === 0 || last ? 1000 : 150)
    return () => window.clearTimeout(timer)
  }, [index, isExiting, onComplete, reducedMotion])

  useEffect(() => {
    if (!isExiting || reducedMotion) return
    // Fallback if the browser interrupts the exit animation.
    const timer = window.setTimeout(onComplete, 1500)
    return () => window.clearTimeout(timer)
  }, [isExiting, onComplete, reducedMotion])

  useEffect(() => {
    if (reducedMotion) return
    const resize = () =>
      setDimension({ width: window.innerWidth, height: window.innerHeight })
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      document.documentElement.style.overflow = previousOverflow
    }
  }, [reducedMotion])

  if (reducedMotion) return null

  const { width, height } = dimension
  const initialPath = `M0 0 L${width} 0 L${width} ${height} Q${width / 2} ${height + 300} 0 ${height} L0 0`
  const targetPath = `M0 0 L${width} 0 L${width} ${height} Q${width / 2} ${height} 0 ${height} L0 0`
  const curve: Variants = {
    initial: { d: initialPath },
    exit: {
      d: targetPath,
      transition: { duration: 0.7, ease, delay: 0.3 },
    },
  }

  return (
    <motion.div
      className="scopewise-preloader"
      role="status"
      aria-label="Welcome to ScopeWise"
      variants={slideUp}
      initial="initial"
      animate={isExiting ? 'exit' : 'initial'}
      onAnimationComplete={(definition) => {
        if (definition === 'exit') onComplete()
      }}
    >
      <motion.p
        className="scopewise-preloader__greeting"
        aria-hidden="true"
        variants={textOpacity}
        initial="initial"
        animate="enter"
      >
        <span className="scopewise-preloader__dot" />
        {words[index]}
      </motion.p>
      <svg
        className="scopewise-preloader__curve"
        viewBox={`0 0 ${width} ${height + 300}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <motion.path
          variants={curve}
          initial="initial"
          animate={isExiting ? 'exit' : 'initial'}
          fill="#070b13"
        />
      </svg>
    </motion.div>
  )
}
