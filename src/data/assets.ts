// Fotografias editoriais locais geradas para o VibeVerse
export const EDITORIAL_ASSETS = {
  analogGolden: '/src/assets/images/style_analog_golden_1797630853741.jpg',
  y2kFlash: '/src/assets/images/style_y2k_flash_1797630854810.jpg',
  dreamyPastel: '/src/assets/images/style_dreamy_pastel_1797630855432.jpg',
  grungeNight: '/src/assets/images/style_grunge_night_1797630855541.jpg',
  cinemaEditorial: '/src/assets/images/style_cinema_editorial_1797630856340.jpg',
  beautyPortrait: '/src/assets/images/style_beauty_portrait_1797630855841.jpg',
} as const;

export const SAMPLE_STUDIO_PHOTOS = [
  { id: 'sample-golden', title: 'Retrato ao Pôr do Sol', url: EDITORIAL_ASSETS.analogGolden, mood: 'Retrato analógico' },
  { id: 'sample-night', title: 'Flash Urbano Noturno', url: EDITORIAL_ASSETS.y2kFlash, mood: 'Editorial noturno' },
  { id: 'sample-lavender', title: 'Luz de Janela Suave', url: EDITORIAL_ASSETS.dreamyPastel, mood: 'Luz natural' },
  { id: 'sample-rooftop', title: 'Estudo no Terraço', url: EDITORIAL_ASSETS.grungeNight, mood: 'Crepúsculo' },
  { id: 'sample-coast', title: 'Estrada na Hora Azul', url: EDITORIAL_ASSETS.cinemaEditorial, mood: 'Paisagem costeira' },
  { id: 'sample-beauty', title: 'Retrato Natural de Estúdio', url: EDITORIAL_ASSETS.beautyPortrait, mood: 'Close-up natural' },
];
