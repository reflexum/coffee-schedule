export const photoFormats = 'image/jpeg,image/png,image/webp';

export async function makeAvatar(file: File) {
  if (file.type && !photoFormats.split(',').includes(file.type)) throw new Error('Выберите фото в формате JPEG, PNG или WebP.');
  if (file.size > 32 * 1024 * 1024) throw new Error('Выберите фото размером до 32 МБ.');

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const crop = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    const size = Math.min(256, crop);
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!crop || !context) throw new Error();
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, (image.naturalWidth - crop) / 2, (image.naturalHeight - crop) / 2, crop, crop, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  } catch {
    throw new Error('Не удалось прочитать фотографию. Выберите другой файл.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
