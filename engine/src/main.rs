//! Mohanagar engine: runs the clear-width kernel on whatever GPU the machine has (Vulkan, Metal, DirectX 12).
//! Usage: mohanagar-engine <dir>   reads params.bin, edges.f32, cell_start.u32, cell_items.u32, rays.f32;
//! writes hits.f32 (metres to the nearest building wall for every ray).
use std::{fs, path::Path, time::Instant};
use wgpu::util::DeviceExt;

fn read(dir: &Path, name: &str) -> Vec<u8> {
    fs::read(dir.join(name)).unwrap_or_else(|e| panic!("cannot read {name}: {e}"))
}

fn main() {
    let dir = std::env::args().nth(1).expect("usage: mohanagar-engine <dir>");
    let dir = Path::new(&dir);
    let params = read(dir, "params.bin"); // f32 ox, oy, cell, max_dist; u32 nx, ny
    let (edges, starts, items, rays) = (read(dir, "edges.f32"), read(dir, "cell_start.u32"), read(dir, "cell_items.u32"), read(dir, "rays.f32"));
    let n_rays = (rays.len() / 16) as u32;

    pollster::block_on(async {
        let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor::default());
        let adapter = instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance, ..Default::default() }).await.expect("no GPU adapter");
        let info = adapter.get_info();
        let lim = adapter.limits();
        let (device, queue) = adapter.request_device(&wgpu::DeviceDescriptor {
            label: None, required_features: wgpu::Features::empty(),
            required_limits: wgpu::Limits { max_storage_buffer_binding_size: lim.max_storage_buffer_binding_size,
                                            max_buffer_size: lim.max_buffer_size, ..wgpu::Limits::default() },
            ..Default::default() }).await.expect("device");
        eprintln!("GPU: {} ({:?}, {})", info.name, info.backend, info.driver);

        let groups = (n_rays + 255) / 256;
        let gx = groups.min(65535);
        let gy = (groups + gx - 1) / gx;
        let mut p = params.clone();
        p.extend_from_slice(bytemuck::bytes_of(&n_rays));
        p.extend_from_slice(bytemuck::bytes_of(&(gx * 256)));

        let st = |data: &[u8], label: &str| device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some(label), contents: data, usage: wgpu::BufferUsages::STORAGE });
        let ub = device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: Some("params"), contents: &p, usage: wgpu::BufferUsages::UNIFORM });
        let (eb, sb, ib, rb) = (st(&edges, "edges"), st(&starts, "starts"), st(&items, "items"), st(&rays, "rays"));
        let size = n_rays as u64 * 4;
        let hb = device.create_buffer(&wgpu::BufferDescriptor { label: Some("hits"), size, usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC, mapped_at_creation: false });
        let readback = device.create_buffer(&wgpu::BufferDescriptor { label: Some("readback"), size, usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });

        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("clearance"), source: wgpu::ShaderSource::Wgsl(include_str!("clearance.wgsl").into()) });
        let pipe = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor { label: None, layout: None, module: &module, entry_point: Some("main"), compilation_options: Default::default(), cache: None });
        let bind = device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &pipe.get_bind_group_layout(0), entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: ub.as_entire_binding() }, wgpu::BindGroupEntry { binding: 1, resource: eb.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 2, resource: sb.as_entire_binding() }, wgpu::BindGroupEntry { binding: 3, resource: ib.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 4, resource: rb.as_entire_binding() }, wgpu::BindGroupEntry { binding: 5, resource: hb.as_entire_binding() }] });

        let t0 = Instant::now();
        let mut enc = device.create_command_encoder(&Default::default());
        { let mut pass = enc.begin_compute_pass(&Default::default()); pass.set_pipeline(&pipe); pass.set_bind_group(0, &bind, &[]); pass.dispatch_workgroups(gx, gy, 1); }
        enc.copy_buffer_to_buffer(&hb, 0, &readback, 0, size);
        queue.submit(Some(enc.finish()));
        let slice = readback.slice(..);
        slice.map_async(wgpu::MapMode::Read, |r| r.expect("map"));
        device.poll(wgpu::PollType::Wait).expect("poll");
        let out = slice.get_mapped_range().to_vec();
        eprintln!("{} rays in {:.2} s", n_rays, t0.elapsed().as_secs_f64());
        fs::write(dir.join("hits.f32"), out).expect("write hits");
    });
}
