import { api } from './client.js'
import { mapPostToUniversity, resolveMediaUrl } from './universities.js'

export function mapScholarship(row) {
  if (!row) return null
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    coverage: row.coverage || 'Varies',
    universities: row.universities ?? 0,
    desc: row.desc || '',
    content: row.content || '',
    image: resolveMediaUrl(row.image) || row.image || null,
    city: row.city || '',
    programId: row.program_id || '',
    degree: row.degree || '',
    teachingLanguage: row.teaching_language || '',
    intake: row.intake || '',
    scholarshipType: row.scholarship_type || '',
    deadline: row.deadline || '',
    eligibility: Array.isArray(row.eligibility) ? row.eligibility : [],
    documents: Array.isArray(row.documents) ? row.documents : [],
    regularRmb: toAmount(row.regular_rmb),
    discountRmb: toAmount(row.discount_rmb),
    levels: Array.isArray(row.scholarship_levels) ? row.scholarship_levels : [],
    info: row.scholarship_info || '',
    isExpired: row.is_expired === true,
  }
}

function toAmount(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** 12000 -> "RMB 12,000" */
export function formatRmb(amount) {
  if (amount === null || amount === undefined) return ''
  return `RMB ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount)}`
}

export async function fetchEducationLevels() {
  const data = await api.get('/education-levels')
  const levels = data?.data?.levels || []
  return levels.map((item) => (typeof item === 'string' ? item : item?.name || item?.label || '')).filter(Boolean)
}

export async function fetchScholarshipOptions() {
  const data = await api.get('/scholarships/options')
  return data?.data?.options || {}
}

/**
 * Server-side search, filters and pagination.
 * Filter values must be exact option labels from fetchScholarshipOptions().
 */
export async function fetchScholarships({
  search = '',
  perPage = 12,
  page = 1,
  degree = '',
  intake = '',
  language = '',
  scholarshipType = '',
  coverage = '',
  city = '',
} = {}) {
  const data = await api.get('/scholarships', {
    search: search || undefined,
    per_page: perPage,
    page,
    degree: degree || undefined,
    intake: intake || undefined,
    teaching_language: language || undefined,
    scholarship_type: scholarshipType || undefined,
    coverage: coverage || undefined,
    city: city || undefined,
  }, {
    // Always fresh: a stale cached list would show old counts after admin edits
    swr: false,
  })
  const payload = data?.data?.scholarships || {}
  const rows = payload.data || []
  return {
    items: rows.map(mapScholarship).filter(Boolean),
    total: payload.total ?? rows.length,
    currentPage: payload.current_page ?? page,
    lastPage: payload.last_page ?? 1,
  }
}

export async function fetchScholarshipBySlug(slug) {
  const data = await api.get(`/scholarships/${encodeURIComponent(slug)}`)
  const scholarship = mapScholarship(data?.data?.scholarship)
  const universities = (data?.data?.universities || []).map((row, i) => mapPostToUniversity(row, i)).filter(Boolean)
  // Admin-linked universities only; the apply form lets the applicant pick from these
  const applicableUniversities = (data?.data?.applicable_universities || []).map((u) => ({ id: u.id, name: u.name }))
  return { scholarship, universities, applicableUniversities }
}
