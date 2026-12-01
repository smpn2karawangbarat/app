import { createClient } from '@supabase/supabase-js'

const supa = createClient(
  'https://smpn2karawangbarat.github.io',
  'sb_publishable_jBmofihbMIrDK31cq6Eyiw_QXrElGlj'
)

// Check existing academic years
const { data: ays, error: ayerr } = await supa.from('academic_years').select('*').order('id', { ascending: true })
if (ayerr) console.error('Error fetching academic_years:', ayerr)
else console.log('Existing academic_years:', JSON.stringify(ays))

// Check existing semesters
const { data: sems, error: semerr } = await supa.from('semesters').select('*').order('id', { ascending: true })
if (semerr) console.error('Error fetching semesters:', semerr)
else console.log('Existing semesters:', JSON.stringify(sems))

// Check existing schools
const { data: schools, error: scerr } = await supa.from('schools').select('*').limit(1)
if (scerr) console.error('Error fetching schools:', scerr)
else console.log('Existing schools:', JSON.stringify(schools))

// Try to insert academic year 2026/2027
const { data: inserted, error: inserr } = await supa.from('academic_years').insert({
  code: '2026/2027',
  name: 'Tahun Pelajaran 2026/2027',
  start_date: '2026-07-01',
  end_date: '2027-06-30',
  is_active: true
}).select().single()

if (inserr) console.error('Error inserting academic_year:', inserr)
else console.log('Inserted academic_year:', JSON.stringify(inserted))

// After inserting academic year, insert semesters 20261 and 20262
if (inserted) {
  const { error: semerr2 } = await supa.from('semesters').insert([
    {
      academic_year_id: inserted.id,
      code: '20261',
      semester_no: 1,
      name: 'Ganjil',
      start_date: '2026-07-01',
      end_date: '2026-12-31',
      is_active: true
    },
    {
      academic_year_id: inserted.id,
      code: '20262',
      semester_no: 2,
      name: 'Genap',
      start_date: '2026-01-01',
      end_date: '2026-06-30',
      is_active: false
    }
  ])
  if (semerr2) console.error('Error inserting semesters:', semerr2)
  else console.log('Inserted semesters OK')
}