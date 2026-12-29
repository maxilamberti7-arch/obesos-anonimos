// Pegá acá los datos de tu proyecto. Mientras estén vacíos, la app abre en MODO DEMO.
// Estos tres valores son públicos por diseño (la clave "anon" no da permisos de escritura).
export const CONFIG = {
  SUPABASE_URL: 'https://xhmngadmkqyhkwursktw.supabase.co',        // ej: https://abcdefgh.supabase.co
  SUPABASE_ANON_KEY: 'sb_publishable_YHKXdKC1sQwXNZbL5upzkg_sLgrtMb-',   // Supabase > Settings > API Keys > Publishable key
  VAPID_PUBLIC_KEY: 'BEZTZ92ud5wgoolbjIJr_ELVHxZBaP3DTi5S6JkqqaPYNAGIckk6OjtVxRtUYTs63gsZJDwaJyLaMW8R5skO_Qw',    // clave PÚBLICA de los avisos push
  // Opcional: imágenes propias para el fondo (fotos, stickers, memes del grupo). Subilas a la carpeta fondos/
  // y listalas acá, por ejemplo: ['fondos/nico.png', 'fondos/asado.jpg']. Vacío = emojis.
  STICKERS: ['fondos/zorro.jpg', 'fondos/fiesta.jpg', 'fondos/espejo.jpg', 'fondos/dieta.jpg'],
  // Foto de cada premio en "Las flexiones del mes". Si un premio queda vacío, usa su emoji.
  // Premios: giga, moroso, early (Madrugador), late (Sobre la hora), leave (Licenciado), zorro, video.
  PREMIOS: {
    giga: 'fondos/papa.jpg',       // El Gigachad
    zorro: 'fondos/zorro.jpg',     // El Zorro
    leave: 'fondos/fiesta.jpg',    // El Licenciado
    late: 'fondos/espejo.jpg',     // Sobre la hora
    moroso: 'fondos/dieta.jpg',    // El Moroso
    early: 'fondos/operado.jpg',   // El Madrugador
    video: 'fondos/mcfly.jpg',     // Video del mes
  },
};
