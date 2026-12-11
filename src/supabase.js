import { createClient } from '@supabase/supabase-js'

// Supabase es opcional: si no están las variables, el historial simplemente no aparece.
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = url && key ? createClient(url, key) : null

// Solo se guarda el análisis (temas, estados y correo), nunca el texto original pegado.
export async function guardarNegociacion(titulo, analisis) {
  if (!supabase) throw new Error('Supabase no está configurado')
  const { error } = await supabase.from('negociaciones').insert({ titulo, analisis })
  if (error) throw error
}

export async function listarNegociaciones() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('negociaciones')
    .select('id, titulo, analisis, creado_en')
    .order('creado_en', { ascending: false })
    .limit(10)
  if (error) throw error
  return data || []
}
