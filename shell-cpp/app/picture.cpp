#include "picture.h"
#include <vector>
#include <wincodec.h>
#include <wrl/client.h>

namespace storm {
using Microsoft::WRL::ComPtr;

Icon icon_of(std::string_view png, UINT size) {
    struct FreeBitmap { void operator()(HBITMAP b) const { DeleteObject(b); } };
    using Bitmap = std::unique_ptr<std::remove_pointer_t<HBITMAP>, FreeBitmap>;
    constexpr UINT MOST = 256;
    ComPtr<IWICImagingFactory> make;
    ComPtr<IWICStream> bytes;
    ComPtr<IWICBitmapDecoder> file;
    ComPtr<IWICBitmapFrameDecode> frame;
    ComPtr<IWICBitmapSource> pixels;
    if (png.empty() || png.size() > MAXDWORD || !size || size > MOST) return {};
    HRESULT is = CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&make));
    if (SUCCEEDED(is)) is = make->CreateStream(&bytes);
    // Windows only reads from there.
    if (SUCCEEDED(is)) is = bytes->InitializeFromMemory(reinterpret_cast<BYTE*>(const_cast<char*>(png.data())), static_cast<DWORD>(png.size()));
    if (SUCCEEDED(is)) is = make->CreateDecoderFromStream(bytes.Get(), nullptr, WICDecodeMetadataCacheOnDemand, &file);
    if (SUCCEEDED(is)) is = file->GetFrame(0, &frame);
    // With its alpha in the colors, so that nothing dark comes in at the edges when it's made smaller.
    if (SUCCEEDED(is)) is = WICConvertBitmapSource(GUID_WICPixelFormat32bppPBGRA, frame.Get(), &pixels);
    UINT width = 0, height = 0;
    if (SUCCEEDED(is)) is = pixels->GetSize(&width, &height);
    if (FAILED(is) || width != height || !width || width > MOST) return {};
    if (width != size) {
        ComPtr<IWICBitmapScaler> scaler;
        is = make->CreateBitmapScaler(&scaler);
        if (SUCCEEDED(is)) is = scaler->Initialize(pixels.Get(), size, size, WICBitmapInterpolationModeFant);
        if (SUCCEEDED(is)) is = scaler.As(&pixels);
    }
    ComPtr<IWICBitmapSource> plain;
    if (SUCCEEDED(is)) is = WICConvertBitmapSource(GUID_WICPixelFormat32bppBGRA, pixels.Get(), &plain);
    std::vector<BYTE> all(size_t{size} * size * 4);
    if (SUCCEEDED(is)) is = plain->CopyPixels(nullptr, size * 4, static_cast<UINT>(all.size()), all.data());
    if (FAILED(is)) return {};

    const int n = static_cast<int>(size);
    const Bitmap color(CreateBitmap(n, n, 1, 32, all.data()));
    // Unused where the picture has alpha, but there has to be one: a row is a multiple of two bytes.
    const std::vector<BYTE> none(size_t{(size + 15) / 16 * 2} * size);
    const Bitmap mask(CreateBitmap(n, n, 1, 1, none.data()));
    if (!color || !mask) return {};
    ICONINFO i{};
    i.fIcon = TRUE;
    i.hbmColor = color.get();
    i.hbmMask = mask.get();
    return Icon(CreateIconIndirect(&i));
}
}
