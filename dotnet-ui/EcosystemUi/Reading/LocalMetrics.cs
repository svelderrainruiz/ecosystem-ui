using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;

namespace EcosystemUi.Facts;

/** The measurements of the machine the panel runs on, taken by the panel itself: cpu load, memory, the disk of the app, uptime, power. */
public sealed record LocalSample(double? CpuPercent, double? MemoryUsedGb, double? MemoryTotalGb, string? Disk, TimeSpan? Uptime, string? Power);

public static class LocalMetrics
{
    private static long _lastIdle, _lastTotal;
    private static double? _cpu;
    private static readonly SemaphoreSlim Gate = new(1, 1);

    /** One sample; the cpu load is the difference between two readings of the system times one second apart (the first call has no load yet). */
    public static async Task<LocalSample> SampleAsync(CancellationToken cancellation)
    {
        double? cpu = await CpuAsync(cancellation).ConfigureAwait(false);
        (double? used, double? total) = Memory();
        string? disk = Disk();
        TimeSpan? up = Uptime();
        return new LocalSample(cpu, used, total, disk, up, Power());
    }

    private static async Task<double?> CpuAsync(CancellationToken cancellation)
    {
        (long idle, long total)? now = IsWindows ? SystemTimes() : ProcStat();
        if (now is null) return _cpu;
        if (_lastTotal > 0 && now.Value.total > _lastTotal)
        {
            var idleDelta = now.Value.idle - _lastIdle;
            var totalDelta = now.Value.total - _lastTotal;
            _cpu = totalDelta > 0 ? Math.Max(0, Math.Min(100, 100.0 * (1 - (double)idleDelta / totalDelta))) : _cpu;
        }
        _lastIdle = now.Value.idle;
        _lastTotal = now.Value.total;
        return _cpu;
    }

    private static bool IsWindows => RuntimeInformation.IsOSPlatform(OSPlatform.Windows);

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length;
        public uint Load;
        public ulong TotalPhysical, AvailablePhysical, TotalPageFile, AvailablePageFile, TotalVirtual, AvailableVirtual, AvailableExtendedVirtual;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus buffer);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemTimes(out long idle, out long kernel, out long user);

    [DllImport("kernel32.dll")]
    private static extern ulong GetTickCount64();

    [StructLayout(LayoutKind.Sequential)]
    private struct PowerStatus
    {
        public byte ACLineStatus, BatteryFlag, BatteryLifePercent, Reserved1;
        public uint BatteryLifeTime, BatteryFullLifeTime;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemPowerStatus(out PowerStatus status);

    private static (long idle, long total)? SystemTimes()
    {
        if (!GetSystemTimes(out var idle, out var kernel, out var user)) return null;
        return (idle, kernel + user);
    }

    private static (long idle, long total)? ProcStat()
    {
        try
        {
            var line = File.ReadLines("/proc/stat").First(l => l.StartsWith("cpu ", StringComparison.Ordinal));
            var parts = line.Split(' ', StringSplitOptions.RemoveEmptyEntries).Skip(1).Select(p => long.Parse(p, CultureInfo.InvariantCulture)).ToArray();
            if (parts.Length < 4) return null;
            var idle = parts[3] + (parts.Length > 4 ? parts[4] : 0);
            return (idle, parts.Sum());
        }
        catch (Exception) { return null; }
    }

    private static (double? used, double? total) Memory()
    {
        if (IsWindows)
        {
            var status = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
            if (!GlobalMemoryStatusEx(ref status)) return (null, null);
            return ((status.TotalPhysical - status.AvailablePhysical) / 1e9, status.TotalPhysical / 1e9);
        }
        try
        {
            var values = File.ReadLines("/proc/meminfo").Select(l => l.Split(':', 2)).ToDictionary(p => p[0].Trim(), p => p[1].Trim().Split(' ').First(), StringComparer.Ordinal);
            if (!values.TryGetValue("MemTotal", out var totalText)) return (null, null);
            var totalKb = double.Parse(totalText, CultureInfo.InvariantCulture);
            var availableKb = values.TryGetValue("MemAvailable", out var availableText) ? double.Parse(availableText, CultureInfo.InvariantCulture) : totalKb * 0.5;
            return ((totalKb - availableKb) * 1024 / 1e9, totalKb * 1024 / 1e9);
        }
        catch (Exception) { return (null, null); }
    }

    private static string? Disk()
    {
        try
        {
            var root = IsWindows ? Path.GetPathRoot(AppContext.BaseDirectory) : "/";
            var drive = new DriveInfo(root!);
            return $"{drive.Name.TrimEnd('\\')} {drive.AvailableFreeSpace / 1e9:F1} GB free of {drive.TotalSize / 1e9:F0} GB";
        }
        catch (Exception) { return null; }
    }

    private static TimeSpan? Uptime()
    {
        try
        {
            if (IsWindows) return TimeSpan.FromMilliseconds(GetTickCount64());
            var first = File.ReadLines("/proc/uptime").First().Split(' ').First();
            return TimeSpan.FromSeconds(double.Parse(first, CultureInfo.InvariantCulture));
        }
        catch (Exception) { return null; }
    }

    private static string? Power()
    {
        if (!IsWindows) return null;
        if (!GetSystemPowerStatus(out var status)) return null;
        var ac = status.ACLineStatus switch { 1 => "AC", 0 => "battery", _ => "power not read" };
        var battery = status.BatteryLifePercent is <= 100 ? $"battery {status.BatteryLifePercent} %" : "battery not read";
        return status.ACLineStatus == 1 && status.BatteryFlag == 128 ? ac : $"{ac}, {battery}";
    }
}
