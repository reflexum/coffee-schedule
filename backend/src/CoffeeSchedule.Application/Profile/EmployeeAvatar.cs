using FluentValidation;
using FluentValidation.Results;
using SkiaSharp;

namespace CoffeeSchedule.Application.Profile;

internal static class EmployeeAvatar
{
    private const int MaxBytes = 3 * 1024 * 1024;
    private const int MaxPixels = 12_000_000;
    private const int ThumbnailSize = 128;

    public static string? ToDataUrl(byte[]? jpeg) => jpeg is null ? null : "data:image/jpeg;base64," + Convert.ToBase64String(jpeg);

    public static byte[] Normalize(string image)
    {
        if (image.Length > 4 * (MaxBytes / 3))
            throw Invalid("Файл должен быть не больше 3 МиБ.");

        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(image);
        }
        catch (FormatException)
        {
            throw Invalid("Не удалось прочитать файл.");
        }

        using var data = SKData.CreateCopy(bytes);
        using var codec = SKCodec.Create(data);
        if (codec is null || codec.EncodedFormat is not (SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Png or SKEncodedImageFormat.Webp))
            throw Invalid("Выберите изображение в формате JPEG, PNG или WebP.");

        var width = codec.Info.Width;
        var height = codec.Info.Height;
        if (width <= 0 || height <= 0 || (long)width * height > MaxPixels)
            throw Invalid("Размер изображения должен быть не больше 12 мегапикселей.");
        if (codec.FrameCount > 1)
            throw Invalid("Для фотографии нужно статическое изображение.");

        using var bitmap = new SKBitmap(width, height, SKColorType.Rgba8888, SKAlphaType.Premul);
        if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success)
            throw Invalid("Не удалось декодировать изображение.");

        using var surface = SKSurface.Create(new SKImageInfo(ThumbnailSize, ThumbnailSize));
        var canvas = surface.Canvas;
        canvas.Clear(SKColors.White);
        const float radius = ThumbnailSize / 2f;
        canvas.Translate(radius, radius);
        Orient(canvas, codec.EncodedOrigin);
        var side = Math.Min(width, height);
        var source = SKRect.Create((width - side) / 2f, (height - side) / 2f, side, side);
        using var pixels = SKImage.FromBitmap(bitmap);
        canvas.DrawImage(pixels, source, new SKRect(-radius, -radius, radius, radius), new SKSamplingOptions(SKFilterMode.Linear));

        using var thumbnail = surface.Snapshot();
        using var jpeg = thumbnail.Encode(SKEncodedImageFormat.Jpeg, 85);
        return jpeg.ToArray();
    }

    // Phone cameras often store orientation in EXIF instead of rotating the raster.
    private static void Orient(SKCanvas canvas, SKEncodedOrigin origin)
    {
        if (origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom)
            canvas.RotateDegrees(90);
        else if (origin == SKEncodedOrigin.LeftBottom)
            canvas.RotateDegrees(-90);
        else if (origin == SKEncodedOrigin.BottomRight)
            canvas.RotateDegrees(180);

        if (origin is SKEncodedOrigin.TopRight or SKEncodedOrigin.RightBottom)
            canvas.Scale(-1, 1);
        else if (origin is SKEncodedOrigin.BottomLeft or SKEncodedOrigin.LeftTop)
            canvas.Scale(1, -1);
    }

    private static ValidationException Invalid(string message) => new([new ValidationFailure("Image", message)]);
}
