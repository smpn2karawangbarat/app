await new Promise(resolve => setTimeout(resolve, 5000))
const { exec } = require('child_process')
exec('cd D:\\GitHub\\app && npx supabase start', (error, stdout, stderr) => {
  if (error) console.error('supabase start error:', error.message)
  if (stderr) console.error('supabase start stderr:', stderr)
  console.log('supabase start stdout:', stdout)
})