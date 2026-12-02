import { nextTick } from 'vue'

let keeping = false

/** True while a route change should not jump the page back to the top. */
export function isScrollKept() {
  return keeping
}

/**
 * Run a navigation (e.g. router.replace with only a new query) without the
 * global "scroll to top" firing. Used when filters are mirrored into the URL.
 */
export async function withKeptScroll(navigate) {
  keeping = true
  try {
    await navigate()
    // let the router's scrollBehavior and the App.vue watcher run while the flag is still set
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 50))
  } finally {
    keeping = false
  }
}
