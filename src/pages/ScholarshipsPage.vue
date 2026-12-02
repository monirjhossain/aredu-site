<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useSiteSettings } from '../composables/useSiteSettings.js'
import { withKeptScroll } from '../composables/keepScroll.js'
import { fetchScholarshipOptions, fetchScholarships, formatRmb } from '../api/scholarships.js'
import { prefetchScholarship } from '../api/prefetch.js'
import NeedHelpBanner from '../components/ui/NeedHelpBanner.vue'

const PAGE_SIZE = 12
const SEARCH_DEBOUNCE_MS = 300

const { whatsapp: WHATSAPP } = useSiteSettings()

const loading = ref(true)
const error = ref('')
const items = ref([])
const total = ref(0)
const lastPage = ref(1)
const page = ref(1)
// Count without any filter, shown in the hero
const overallTotal = ref(null)
const options = ref({ degree: [], language: [], intake: [], scholarship_type: [] })
const query = ref('')
const filters = ref({
  degree: '',
  language: '',
  intake: '',
  scholarship_type: '',
})
const filtersOpen = ref(false)

let requestSeq = 0
let searchTimer = null

// ---- Filters, search and page live in the URL (?q=&degree=&language=&intake=&type=&page=) ----
const route = useRoute()
const router = useRouter()
// True while state is being copied from the URL, so the watchers below do not reload twice
let applyingUrl = false

function firstValue(value) {
  return (Array.isArray(value) ? value[0] : value) || ''
}

function stateFromQuery(q) {
  const pageNumber = parseInt(firstValue(q.page), 10)
  return {
    query: String(firstValue(q.q)),
    filters: {
      degree: String(firstValue(q.degree)),
      language: String(firstValue(q.language)),
      intake: String(firstValue(q.intake)),
      scholarship_type: String(firstValue(q.type)),
    },
    page: Number.isFinite(pageNumber) && pageNumber > 0 ? pageNumber : 1,
  }
}

function applyState(state) {
  query.value = state.query
  filters.value = { ...state.filters }
  page.value = state.page
}

function currentQuery() {
  const q = {}
  if (query.value.trim()) q.q = query.value.trim()
  if (filters.value.degree) q.degree = filters.value.degree
  if (filters.value.language) q.language = filters.value.language
  if (filters.value.intake) q.intake = filters.value.intake
  if (filters.value.scholarship_type) q.type = filters.value.scholarship_type
  if (page.value > 1) q.page = String(page.value)
  return q
}

function sameQuery(a, b) {
  return ['q', 'degree', 'language', 'intake', 'type', 'page'].every((key) => firstValue(a[key]) === firstValue(b[key]))
}

// replace (not push): typing or changing a filter should not fill the back button history
function syncUrl() {
  const next = currentQuery()
  if (sameQuery(next, route.query)) return
  withKeptScroll(() => router.replace({ query: next })).catch(() => {})
}

// Open straight from a shared or reloaded link
applyState(stateFromQuery(route.query))

const activeFilterCount = computed(() =>
  [filters.value.degree, filters.value.language, filters.value.intake, filters.value.scholarship_type, query.value.trim()].filter(
    Boolean,
  ).length,
)

// Page numbers with "…" gaps, e.g. 1 … 4 5 6 … 20
const pageItems = computed(() => {
  const last = lastPage.value
  const cur = page.value
  const nums = [...new Set([1, last, cur - 1, cur, cur + 1])]
    .filter((n) => n >= 1 && n <= last)
    .sort((a, b) => a - b)
  const out = []
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push('…')
    out.push(n)
  })
  return out
})

async function load() {
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  syncUrl()
  try {
    const result = await fetchScholarships({
      search: query.value.trim(),
      degree: filters.value.degree,
      intake: filters.value.intake,
      language: filters.value.language,
      scholarshipType: filters.value.scholarship_type,
      perPage: PAGE_SIZE,
      page: page.value,
    })
    // Ignore responses for a request that has already been replaced
    if (seq !== requestSeq) return
    items.value = result.items
    total.value = result.total
    lastPage.value = Math.max(1, result.lastPage || 1)
    if (!activeFilterCount.value) overallTotal.value = result.total
    // A shared link can point past the last page (results changed since): fall back to the last one
    if (page.value > lastPage.value) {
      page.value = lastPage.value
      return load()
    }
  } catch (e) {
    if (seq !== requestSeq) return
    console.error(e)
    error.value = e.message || 'Could not load scholarships'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function resetToFirstPageAndLoad() {
  clearTimeout(searchTimer)
  page.value = 1
  load()
}

function goToPage(n) {
  if (n < 1 || n > lastPage.value || n === page.value || loading.value) return
  page.value = n
  load()
  document.getElementById('scholarship-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

onMounted(async () => {
  try {
    options.value = { ...options.value, ...(await fetchScholarshipOptions()) }
  } catch (e) {
    console.error(e)
  }
  load()
})

// Filter dropdowns: fire immediately
watch(
  () => ({ ...filters.value }),
  () => {
    if (applyingUrl) return
    resetToFirstPageAndLoad()
  },
)

// Search text: wait for typing to pause
watch(query, () => {
  if (applyingUrl) return
  clearTimeout(searchTimer)
  searchTimer = setTimeout(resetToFirstPageAndLoad, SEARCH_DEBOUNCE_MS)
})

// The URL changed from outside (back button, nav link to /scholarships): follow it
watch(
  () => route.query,
  async (q) => {
    if (route.name !== 'scholarships') return
    if (sameQuery(currentQuery(), q)) return
    applyingUrl = true
    clearTimeout(searchTimer)
    applyState(stateFromQuery(q))
    await nextTick()
    applyingUrl = false
    load()
  },
)

function cell(value) {
  return value || '—'
}

function clearFilters() {
  query.value = ''
  filters.value = {
    degree: '',
    language: '',
    intake: '',
    scholarship_type: '',
  }
}

function onSearch() {
  filtersOpen.value = false
  resetToFirstPageAndLoad()
}
</script>

<template>
  <div>
    <section class="relative overflow-hidden bg-gradient-to-br from-[#0A1628] via-[#132746] to-[#1f4b67] text-white">
      <div class="pointer-events-none absolute inset-0 texture-grid opacity-25"></div>
      <div class="pointer-events-none absolute -right-24 top-0 h-72 w-72 rounded-full bg-crimson/20 blur-3xl"></div>
      <div class="pointer-events-none absolute -left-16 bottom-0 h-56 w-56 rounded-full bg-jade/20 blur-3xl"></div>

      <div class="relative site-container py-12 sm:py-14 lg:py-16">
        <div class="max-w-3xl">
          <div class="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
            <i class="ti ti-rosette-discount-check text-[14px]"></i>
            Scholarships directory
          </div>
          <h1 class="mt-5 font-display text-[1.9rem] font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-[2.8rem]">
            Find funded programs that match your degree, language and intake.
          </h1>
          <p class="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/60">
            Browse live scholarship offers from AR Education — compare coverage, deadlines and apply with counsellor support.
          </p>
        </div>

        <form
          class="mt-8 rounded-[1.5rem] bg-white/10 p-3 backdrop-blur-md ring-1 ring-white/15 transition focus-within:ring-2 focus-within:ring-white/30 sm:p-4"
          @submit.prevent="onSearch"
        >
          <div class="flex flex-col gap-3 lg:flex-row">
            <div class="flex flex-1 items-center gap-3 rounded-2xl bg-white px-4 py-3">
              <i class="ti ti-search text-[18px] text-ink/35"></i>
              <input
                v-model="query"
                type="search"
                placeholder="Search program, city, scholarship type…"
                class="w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink/35"
              />
            </div>
            <div class="grid gap-3 sm:grid-cols-2 lg:w-[340px]">
              <select
                v-model="filters.scholarship_type"
                class="rounded-2xl border border-white/15 bg-white px-4 py-3 text-[13px] font-semibold text-ink outline-none"
              >
                <option value="">All scholarship types</option>
                <option v-for="item in options.scholarship_type" :key="item" :value="item">{{ item }}</option>
              </select>
              <button
                type="submit"
                class="inline-flex items-center justify-center gap-2 rounded-2xl bg-crimson px-5 py-3 text-[13px] font-semibold text-white transition hover:brightness-110"
              >
                Search now
                <i class="ti ti-arrow-right"></i>
              </button>
            </div>
          </div>
        </form>

        <div class="mt-6 flex flex-wrap items-center gap-3 text-[12px] text-white/55">
          <span class="rounded-full bg-white/10 px-3 py-1">{{ overallTotal ?? total }} programs</span>
          <span class="rounded-full bg-white/10 px-3 py-1">Live from admin</span>
        </div>
      </div>
    </section>

    <section id="scholarship-results" class="site-container scroll-mt-24 py-10 lg:py-12">
      <div class="mb-6 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <div class="text-[12px] font-bold uppercase tracking-[0.14em] text-crimson">Results</div>
          <h2 class="mt-1 font-display text-2xl font-extrabold text-ink sm:text-3xl">
            <span v-if="loading && !items.length">Searching…</span>
            <span v-else>{{ total }} {{ total === 1 ? 'scholarship' : 'scholarships' }} found</span>
          </h2>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white px-4 py-2 text-[13px] font-semibold text-ink lg:hidden"
            @click="filtersOpen = !filtersOpen"
          >
            <i class="ti ti-filter"></i>
            Filters
            <span v-if="activeFilterCount" class="rounded-full bg-crimson px-2 py-0.5 text-[11px] text-white">
              {{ activeFilterCount }}
            </span>
          </button>
          <div class="rounded-full bg-[#F7F8FA] px-4 py-2 text-[13px] font-medium text-ink/55">
            <span v-if="loading">Loading…</span>
            <span v-else-if="lastPage > 1">Page {{ page }} of {{ lastPage }}</span>
            <span v-else>{{ total }} matching offers</span>
          </div>
        </div>
      </div>

      <div v-if="error && items.length" class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 text-[13px] text-red-700 ring-1 ring-red-100">
        <span>{{ error }}</span>
        <button type="button" class="font-semibold underline" @click="load()">Try again</button>
      </div>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-8">
        <aside class="space-y-4" :class="filtersOpen ? 'block' : 'hidden lg:block'">
          <div class="rounded-[1.5rem] bg-white p-5 ring-1 ring-ink/8">
            <div class="flex items-center justify-between gap-3">
              <div class="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/35">Quick filters</div>
              <button
                v-if="activeFilterCount"
                type="button"
                class="text-[12px] font-semibold text-crimson hover:underline"
                @click="clearFilters"
              >
                Clear all
              </button>
            </div>

            <div class="mt-4 space-y-3">
              <div>
                <label class="mb-2 block text-[12px] font-semibold text-ink/45">Degree</label>
                <select
                  v-model="filters.degree"
                  class="w-full rounded-xl border border-ink/10 bg-[#F7F8FA] px-4 py-3 text-[13px] text-ink outline-none focus:border-crimson"
                >
                  <option value="">All degrees</option>
                  <option v-for="item in options.degree" :key="item" :value="item">{{ item }}</option>
                </select>
              </div>
              <div>
                <label class="mb-2 block text-[12px] font-semibold text-ink/45">Teaching language</label>
                <select
                  v-model="filters.language"
                  class="w-full rounded-xl border border-ink/10 bg-[#F7F8FA] px-4 py-3 text-[13px] text-ink outline-none focus:border-crimson"
                >
                  <option value="">All languages</option>
                  <option v-for="item in options.language" :key="item" :value="item">{{ item }}</option>
                </select>
              </div>
              <div>
                <label class="mb-2 block text-[12px] font-semibold text-ink/45">Intake</label>
                <select
                  v-model="filters.intake"
                  class="w-full rounded-xl border border-ink/10 bg-[#F7F8FA] px-4 py-3 text-[13px] text-ink outline-none focus:border-crimson"
                >
                  <option value="">All intakes</option>
                  <option v-for="item in options.intake" :key="item" :value="item">{{ item }}</option>
                </select>
              </div>
              <div>
                <label class="mb-2 block text-[12px] font-semibold text-ink/45">Scholarship type</label>
                <select
                  v-model="filters.scholarship_type"
                  class="w-full rounded-xl border border-ink/10 bg-[#F7F8FA] px-4 py-3 text-[13px] text-ink outline-none focus:border-crimson"
                >
                  <option value="">All types</option>
                  <option v-for="item in options.scholarship_type" :key="item" :value="item">{{ item }}</option>
                </select>
              </div>
              <button
                type="button"
                class="w-full rounded-xl border border-ink/10 px-4 py-3 text-[13px] font-semibold text-ink transition hover:bg-[#F7F8FA]"
                @click="clearFilters"
              >
                Clear filters
              </button>
            </div>
          </div>

          <div class="rounded-[1.5rem] bg-ink p-5 text-white">
            <div class="text-[11px] font-bold uppercase tracking-[0.14em] text-white/40">Not sure what fits?</div>
            <div class="mt-2 font-display text-xl font-extrabold">Check eligibility in minutes</div>
            <p class="mt-2 text-[13px] leading-relaxed text-white/55">
              Use the free checker, then talk to a counsellor in Bangla.
            </p>
            <div class="mt-5 flex flex-col gap-2">
              <RouterLink
                to="/tools/scholarship-checker"
                class="inline-flex items-center justify-center gap-2 rounded-xl bg-crimson px-4 py-3 text-[13px] font-semibold text-white transition hover:brightness-110"
              >
                Scholarship checker
                <i class="ti ti-arrow-right"></i>
              </RouterLink>
              <a
                :href="WHATSAPP"
                target="_blank"
                rel="noopener"
                class="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-[13px] font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15"
              >
                <i class="ti ti-brand-whatsapp text-[16px]"></i>
                WhatsApp us
              </a>
            </div>
          </div>

          <NeedHelpBanner />
        </aside>

        <div>
          <!-- First load: skeleton -->
          <div v-if="loading && !items.length" class="grid gap-4 sm:grid-cols-2">
            <div v-for="n in 6" :key="n" class="h-56 animate-pulse rounded-[1.5rem] bg-[#EEF1F4]"></div>
          </div>

          <!-- Failed and nothing to show -->
          <div
            v-else-if="error && !items.length"
            class="rounded-[1.5rem] bg-white px-6 py-16 text-center ring-1 ring-ink/8"
          >
            <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <i class="ti ti-alert-triangle text-[24px]"></i>
            </div>
            <h3 class="mt-4 font-display text-xl font-extrabold text-ink">Could not load scholarships</h3>
            <p class="mx-auto mt-2 max-w-md text-[14px] text-ink/50">{{ error }}</p>
            <button
              type="button"
              class="mt-6 inline-flex rounded-xl bg-ink px-5 py-3 text-[13px] font-semibold text-white"
              @click="load()"
            >
              Try again
            </button>
          </div>

          <div
            v-else-if="!items.length"
            class="rounded-[1.5rem] bg-white px-6 py-16 text-center ring-1 ring-ink/8"
          >
            <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-crimson/10 text-crimson">
              <i class="ti ti-search-off text-[24px]"></i>
            </div>
            <h3 class="mt-4 font-display text-xl font-extrabold text-ink">No scholarships match</h3>
            <p class="mx-auto mt-2 max-w-md text-[14px] text-ink/50">
              Try another search or clear filters to see all available programs.
            </p>
            <button
              type="button"
              class="mt-6 inline-flex rounded-xl bg-ink px-5 py-3 text-[13px] font-semibold text-white"
              @click="clearFilters"
            >
              Reset filters
            </button>
          </div>

          <template v-else>
            <div
              class="grid gap-4 transition-opacity sm:grid-cols-2"
              :class="loading ? 'pointer-events-none opacity-50' : ''"
              :aria-busy="loading ? 'true' : 'false'"
            >
              <article
                v-for="row in items"
                :key="row.slug"
                class="group relative flex flex-col overflow-hidden rounded-[1.5rem] bg-white ring-1 ring-ink/8 transition duration-300 hover:-translate-y-1 hover:shadow-lift hover:ring-crimson/20"
                @mouseenter="prefetchScholarship(row.slug)"
              >
                <div class="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-crimson via-jade to-crimson opacity-80"></div>
                <div class="flex flex-1 flex-col p-5 sm:p-6">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <span
                          v-if="row.scholarshipType"
                          class="rounded-full bg-crimson/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-crimson"
                        >
                          {{ row.scholarshipType }}
                        </span>
                        <span
                          v-if="row.coverage"
                          class="rounded-full bg-jade/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-jade"
                        >
                          {{ row.coverage }}
                        </span>
                      </div>
                      <RouterLink
                        :to="`/scholarship/${row.slug}`"
                        class="mt-3 block font-display text-[1.15rem] font-extrabold leading-snug text-ink transition group-hover:text-crimson"
                      >
                        {{ row.name }}
                      </RouterLink>
                      <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink/45">
                        <span v-if="row.city" class="inline-flex items-center gap-1">
                          <i class="ti ti-map-pin text-[14px]"></i>
                          {{ row.city }}
                        </span>
                        <span v-if="row.programId" class="inline-flex items-center gap-1">
                          <i class="ti ti-id text-[14px]"></i>
                          {{ row.programId }}
                        </span>
                      </div>
                    </div>
                    <span
                      class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F7F8FA] text-crimson transition group-hover:bg-crimson group-hover:text-white"
                    >
                      <i class="ti ti-rosette-discount-check text-[18px]"></i>
                    </span>
                  </div>

                  <p v-if="row.desc" class="mt-4 line-clamp-2 text-[13.5px] leading-relaxed text-ink/50">
                    {{ row.desc }}
                  </p>

                  <div class="mt-5 grid grid-cols-2 gap-2">
                    <div class="rounded-xl bg-[#F7F8FA] px-3 py-2.5">
                      <div class="text-[10px] font-bold uppercase tracking-[0.12em] text-ink/35">Degree</div>
                      <div class="mt-1 text-[12.5px] font-semibold text-ink/80">{{ cell(row.degree) }}</div>
                    </div>
                    <div class="rounded-xl bg-[#F7F8FA] px-3 py-2.5">
                      <div class="text-[10px] font-bold uppercase tracking-[0.12em] text-ink/35">Language</div>
                      <div class="mt-1 text-[12.5px] font-semibold text-ink/80">{{ cell(row.teachingLanguage) }}</div>
                    </div>
                    <div class="rounded-xl bg-[#F7F8FA] px-3 py-2.5">
                      <div class="text-[10px] font-bold uppercase tracking-[0.12em] text-ink/35">Intake</div>
                      <div class="mt-1 whitespace-pre-line text-[12.5px] font-semibold text-ink/80">{{ cell(row.intake) }}</div>
                    </div>
                    <div class="rounded-xl bg-[#F7F8FA] px-3 py-2.5">
                      <div class="text-[10px] font-bold uppercase tracking-[0.12em] text-ink/35">Deadline</div>
                      <div class="mt-1 text-[12.5px] font-semibold text-ink/80">{{ cell(row.deadline) }}</div>
                    </div>
                  </div>

                  <div
                    v-if="row.regularRmb !== null || row.discountRmb !== null"
                    class="mt-2 rounded-xl bg-jade/10 px-3 py-2.5 ring-1 ring-jade/20"
                  >
                    <div class="text-[10px] font-bold uppercase tracking-[0.12em] text-jade">Tuition</div>
                    <div class="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span v-if="row.discountRmb !== null" class="text-[15px] font-extrabold text-ink">
                        {{ formatRmb(row.discountRmb) }}
                      </span>
                      <span
                        v-if="row.regularRmb !== null"
                        class="text-[12.5px] font-semibold"
                        :class="row.discountRmb !== null ? 'text-ink/40 line-through' : 'text-ink/80'"
                      >
                        {{ formatRmb(row.regularRmb) }}
                      </span>
                    </div>
                  </div>

                  <div class="mt-5 flex flex-col gap-2 border-t border-ink/6 pt-4 sm:flex-row">
                    <RouterLink
                      :to="`/scholarship/${row.slug}`"
                      class="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-ink/10 px-4 py-3 text-[13px] font-semibold text-ink transition hover:bg-[#F7F8FA]"
                    >
                      View details
                    </RouterLink>
                    <RouterLink
                      :to="`/scholarships/${row.slug}/apply`"
                      class="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-crimson px-4 py-3 text-[13px] font-semibold text-white transition hover:brightness-110"
                    >
                      Apply now
                      <i class="ti ti-arrow-right"></i>
                    </RouterLink>
                  </div>
                </div>
              </article>
            </div>

            <nav
              v-if="lastPage > 1"
              class="mt-8 flex flex-wrap items-center justify-center gap-2"
              aria-label="Scholarship pages"
            >
              <button
                type="button"
                class="rounded-xl border border-ink/10 bg-white px-4 py-2 text-[13px] font-semibold text-ink transition hover:bg-[#F7F8FA] disabled:cursor-not-allowed disabled:opacity-40"
                :disabled="page <= 1 || loading"
                @click="goToPage(page - 1)"
              >
                Previous
              </button>
              <template v-for="(p, i) in pageItems" :key="`${p}-${i}`">
                <span v-if="p === '…'" class="px-2 text-ink/40">…</span>
                <button
                  v-else
                  type="button"
                  class="min-w-[40px] rounded-xl px-3 py-2 text-[13px] font-semibold transition"
                  :class="p === page ? 'bg-ink text-white' : 'border border-ink/10 bg-white text-ink hover:bg-[#F7F8FA]'"
                  :aria-current="p === page ? 'page' : null"
                  @click="goToPage(p)"
                >
                  {{ p }}
                </button>
              </template>
              <button
                type="button"
                class="rounded-xl border border-ink/10 bg-white px-4 py-2 text-[13px] font-semibold text-ink transition hover:bg-[#F7F8FA] disabled:cursor-not-allowed disabled:opacity-40"
                :disabled="page >= lastPage || loading"
                @click="goToPage(page + 1)"
              >
                Next
              </button>
            </nav>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>
