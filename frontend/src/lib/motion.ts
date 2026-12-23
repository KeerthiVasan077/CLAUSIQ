import type { Transition } from "framer-motion";

/** Standardized calibrated spring physics for NoticePlain Phase 2. */
export const NP_SPRING: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 30,
  mass: 0.8,
};

/** Gentle layout spring for smooth shared-element morphs. */
export const NP_LAYOUT_SPRING: Transition = {
  type: "spring",
  stiffness: 320,
  damping: 32,
  mass: 0.9,
};

/** Right-panel container cascade config. */
export const CASCADE_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.04,
    },
  },
};

/** Right-panel card reveal: subtle vertical lift + blur-to-sharp. */
export const CASCADE_ITEM = {
  hidden: {
    opacity: 0,
    y: 12,
    filter: "blur(4px)",
  },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: NP_SPRING,
  },
};
