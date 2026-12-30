//! Multi-monitor screen capture and DPI-aware virtual desktop coordinate mapping.
//! Mirrors farzaa/clicky's CompanionScreenCaptureUtility.swift:
//! - Cursor screen sorted first ("primary focus")
//! - Resized to max 1280px longest edge JPEG (quality 80)
//! - Exact virtual desktop originX/originY + scaleFactor tracking
//! - Own overlay excluded from capture via WDA_EXCLUDEFROMCAPTURE

use base64::Engine;
use image::codecs::jpeg::JpegEncoder;
use image::{imageops::FilterType, RgbaImage};
use serde::{Deserialize, Serialize};
use std::io::Cursor;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub index: usize,
    pub label: String,
    pub is_primary: bool,
    pub is_cursor_screen: bool,
    pub origin_x: i32,
    pub origin_y: i32,
    pub width_px: u32,
    pub height_px: u32,
    pub dpi_scale: f64,
    pub logical_width: f64,
    pub logical_height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VirtualDesktopBounds {
    pub min_x: i32,
    pub min_y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone)]
pub struct ScreenCapture {
    pub monitor: MonitorInfo,
    pub jpeg_bytes: Vec<u8>,
    pub jpeg_base64: String,
    pub shot_width: u32,
    pub shot_height: u32,
}

/// Convert a coordinate returned in screenshot pixel space (`sx, sy`) on `monitor`
/// into overlay-local CSS pixel coordinates relative to `virtual_bounds`.
pub fn map_screenshot_to_overlay_coords(
    sx: f64,
    sy: f64,
    shot_w: u32,
    shot_h: u32,
    monitor: &MonitorInfo,
    virtual_bounds: &VirtualDesktopBounds,
) -> (f64, f64) {
    let clamped_x = sx.clamp(0.0, shot_w as f64);
    let clamped_y = sy.clamp(0.0, shot_h as f64);
    let phys_x = monitor.origin_x as f64 + (clamped_x / shot_w.max(1) as f64) * monitor.width_px as f64;
    let phys_y = monitor.origin_y as f64 + (clamped_y / shot_h.max(1) as f64) * monitor.height_px as f64;
    let scale = if monitor.dpi_scale > 0.0 {
        monitor.dpi_scale
    } else {
        1.0
    };
    // Overlay window spans the physical virtual desktop, and WebView2 maps CSS pixels by primary DPI
    // or per-monitor DPI; returning offset relative to virtual_bounds.min_x/min_y in logical space:
    let overlay_x = (phys_x - virtual_bounds.min_x as f64) / scale;
    let overlay_y = (phys_y - virtual_bounds.min_y as f64) / scale;
    (overlay_x, overlay_y)
}

pub fn compute_virtual_bounds(monitors: &[MonitorInfo]) -> VirtualDesktopBounds {
    if monitors.is_empty() {
        return VirtualDesktopBounds {
            min_x: 0,
            min_y: 0,
            width: 1920,
            height: 1080,
        };
    }
    let min_x = monitors.iter().map(|m| m.origin_x).min().unwrap_or(0);
    let min_y = monitors.iter().map(|m| m.origin_y).min().unwrap_or(0);
    let max_x = monitors
        .iter()
        .map(|m| m.origin_x + m.width_px as i32)
        .max()
        .unwrap_or(1920);
    let max_y = monitors
        .iter()
        .map(|m| m.origin_y + m.height_px as i32)
        .max()
        .unwrap_or(1080);
    VirtualDesktopBounds {
        min_x,
        min_y,
        width: (max_x - min_x).max(1) as u32,
        height: (max_y - min_y).max(1) as u32,
    }
}

pub fn resize_dims(width: u32, height: u32, max_edge: u32) -> (u32, u32) {
    if width <= max_edge && height <= max_edge {
        return (width.max(1), height.max(1));
    }
    if width >= height {
        let h = ((height as f64 / width as f64) * max_edge as f64).round() as u32;
        (max_edge, h.max(1))
    } else {
        let w = ((width as f64 / height as f64) * max_edge as f64).round() as u32;
        (w.max(1), max_edge)
    }
}

#[cfg(target_os = "windows")]
pub fn enumerate_monitors() -> Vec<MonitorInfo> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{LPARAM, POINT, RECT};
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFOEXW,
    };
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    struct Collector {
        items: Vec<(RECT, bool, f64)>,
    }

    unsafe extern "system" fn callback(
        hmon: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        let collector = &mut *(lparam.0 as *mut Collector);
        let mut info = MONITORINFOEXW::default();
        info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(hmon, &mut info.monitorInfo as *mut _ as *mut _).as_bool() {
            let mut dpi_x: u32 = 96;
            let mut dpi_y: u32 = 96;
            let _ = GetDpiForMonitor(hmon, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y);
            let scale = (dpi_x as f64 / 96.0).max(0.5);
            let is_primary = (info.monitorInfo.dwFlags & 1) != 0;
            collector.items.push((info.monitorInfo.rcMonitor, is_primary, scale));
        }
        BOOL(1)
    }

    let mut collector = Collector { items: Vec::new() };
    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(callback),
            LPARAM(&mut collector as *mut _ as isize),
        );
    }

    let mut cursor = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut cursor);
    }

    let mut monitors: Vec<MonitorInfo> = collector
        .items
        .into_iter()
        .enumerate()
        .map(|(idx, (r, is_primary, scale))| {
            let width_px = (r.right - r.left).max(1) as u32;
            let height_px = (r.bottom - r.top).max(1) as u32;
            let is_cursor_screen = cursor.x >= r.left
                && cursor.x < r.right
                && cursor.y >= r.top
                && cursor.y < r.bottom;
            MonitorInfo {
                index: idx,
                label: format!("screen {}", idx + 1),
                is_primary,
                is_cursor_screen,
                origin_x: r.left,
                origin_y: r.top,
                width_px,
                height_px,
                dpi_scale: scale,
                logical_width: width_px as f64 / scale,
                logical_height: height_px as f64 / scale,
            }
        })
        .collect();

    // Sort so cursor monitor is always first (matching CompanionScreenCaptureUtility.swift)
    monitors.sort_by_key(|m| !m.is_cursor_screen);
    let mon_count = monitors.len();
    for (i, m) in monitors.iter_mut().enumerate() {
        m.index = i;
        m.label = if mon_count == 1 {
            "user's screen (cursor is here)".to_string()
        } else if m.is_cursor_screen {
            format!("screen {} of {} — cursor is on this screen (primary focus)", i + 1, mon_count)
        } else {
            format!("screen {} of {} — secondary screen", i + 1, mon_count)
        };
    }

    monitors
}

#[cfg(target_os = "windows")]
pub fn get_cursor_position() -> (i32, i32) {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut pt = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut pt);
    }
    (pt.x, pt.y)
}

#[cfg(target_os = "windows")]
pub fn capture_active_monitor() -> Result<ScreenCapture, String> {
    let monitors = enumerate_monitors();
    let monitor = monitors
        .into_iter()
        .next()
        .ok_or_else(|| "No monitors detected".to_string())?;
    capture_monitor_gdi(&monitor)
}

#[cfg(target_os = "windows")]
fn capture_monitor_gdi(monitor: &MonitorInfo) -> Result<ScreenCapture, String> {
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        SRCCOPY,
    };

    let w = monitor.width_px as i32;
    let h = monitor.height_px as i32;

    unsafe {
        let hdc_screen = GetDC(None);
        let hdc_mem = CreateCompatibleDC(Some(hdc_screen));
        let hbm = CreateCompatibleBitmap(hdc_screen, w, h);
        let old = SelectObject(hdc_mem, hbm.into());

        let blit_ok = BitBlt(
            hdc_mem,
            0,
            0,
            w,
            h,
            Some(hdc_screen),
            monitor.origin_x,
            monitor.origin_y,
            SRCCOPY,
        );

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h, // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut bgra = vec![0u8; (w * h * 4) as usize];
        let lines = GetDIBits(
            hdc_mem,
            hbm,
            0,
            h as u32,
            Some(bgra.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        );

        SelectObject(hdc_mem, old);
        let _ = DeleteObject(hbm.into());
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(None, hdc_screen);

        if blit_ok.is_err() || lines == 0 {
            return Err("GDI screen capture failed".to_string());
        }

        // Convert BGRA -> RGBA
        for chunk in bgra.chunks_exact_mut(4) {
            chunk.swap(0, 2);
            chunk[3] = 255;
        }

        let img = RgbaImage::from_raw(monitor.width_px, monitor.height_px, bgra)
            .ok_or_else(|| "Failed to construct RGBA image".to_string())?;
        let (target_w, target_h) = resize_dims(monitor.width_px, monitor.height_px, 1280);
        let resized = if target_w != monitor.width_px || target_h != monitor.height_px {
            image::imageops::resize(&img, target_w, target_h, FilterType::Triangle)
        } else {
            img
        };

        // Convert to RGB8 JPEG quality 80
        let rgb = image::DynamicImage::ImageRgba8(resized).to_rgb8();
        let mut jpeg_bytes = Vec::new();
        let mut cursor = Cursor::new(&mut jpeg_bytes);
        let mut enc = JpegEncoder::new_with_quality(&mut cursor, 80);
        enc.encode_image(&rgb).map_err(|e| e.to_string())?;

        let jpeg_base64 = base64::engine::general_purpose::STANDARD.encode(&jpeg_bytes);
        Ok(ScreenCapture {
            monitor: monitor.clone(),
            jpeg_bytes,
            jpeg_base64,
            shot_width: target_w,
            shot_height: target_h,
        })
    }
}

#[cfg(not(target_os = "windows"))]
pub fn enumerate_monitors() -> Vec<MonitorInfo> {
    vec![]
}

#[cfg(not(target_os = "windows"))]
pub fn get_cursor_position() -> (i32, i32) {
    (0, 0)
}

#[cfg(not(target_os = "windows"))]
pub fn capture_active_monitor() -> Result<ScreenCapture, String> {
    Err("Windows only".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_negative_origin_and_150_dpi() {
        let primary = MonitorInfo {
            index: 0,
            label: "primary".into(),
            is_primary: true,
            is_cursor_screen: true,
            origin_x: 0,
            origin_y: 0,
            width_px: 1920,
            height_px: 1080,
            dpi_scale: 1.5,
            logical_width: 1280.0,
            logical_height: 720.0,
        };
        let left_monitor = MonitorInfo {
            index: 1,
            label: "left".into(),
            is_primary: false,
            is_cursor_screen: false,
            origin_x: -1920,
            origin_y: 0,
            width_px: 1920,
            height_px: 1080,
            dpi_scale: 1.0,
            logical_width: 1920.0,
            logical_height: 1080.0,
        };
        let vb = compute_virtual_bounds(&[primary.clone(), left_monitor.clone()]);
        assert_eq!(vb.min_x, -1920);
        assert_eq!(vb.width, 3840);

        let (ox, oy) = map_screenshot_to_overlay_coords(640.0, 360.0, 1280, 720, &primary, &vb);
        // Physical: (960, 540); relative to min_x (-1920): 2880 / 1.5 = 1920, 540 / 1.5 = 360
        assert!((ox - 1920.0).abs() < 0.01);
        assert!((oy - 360.0).abs() < 0.01);

        let (lx, ly) =
            map_screenshot_to_overlay_coords(640.0, 360.0, 1280, 720, &left_monitor, &vb);
        assert!((lx - 960.0).abs() < 0.01);
        assert!((ly - 540.0).abs() < 0.01);
    }

    #[test]
    fn resizes_preserving_aspect_ratio() {
        assert_eq!(resize_dims(2560, 1440, 1280), (1280, 720));
        assert_eq!(resize_dims(1080, 1920, 1280), (720, 1280));
        assert_eq!(resize_dims(800, 600, 1280), (800, 600));
    }
}
