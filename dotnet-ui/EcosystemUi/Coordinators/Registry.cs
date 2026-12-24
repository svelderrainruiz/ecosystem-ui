using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace EcosystemUi.Coordinators;

/** One coordinator of the registry: its name, title, model and the session the launcher resumes. */
public sealed record Coordinator(string Name, string Title, string Model, string Session);

/** One live copilot process of this machine. */
public sealed record CopilotProcess(int Pid, int ParentPid, DateTime? Started, string Path, string CommandLine);

public static class Registry
{
    public static string DefaultPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ollama-cloud", "coordinators.json");

    /** The coordinators of the config (tools\coordinators.example.json of ecosystem-ops shows its shape); an empty list when the file is missing or unreadable. */
    public static IReadOnlyList<Coordinator> Load(string? path = null)
    {
        var file = path ?? DefaultPath;
        if (!File.Exists(file)) return Array.Empty<Coordinator>();
        try
        {
            using var document = JsonDocument.Parse(File.ReadAllText(file));
            var list = new List<Coordinator>();
            if (document.RootElement.TryGetProperty("coordinators", out var coordinators) && coordinators.ValueKind == JsonValueKind.Object)
            {
                foreach (var entry in coordinators.EnumerateObject())
                {
                    string? Get(string key) => entry.Value.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
                    list.Add(new Coordinator(entry.Name, Get("title") ?? "", Get("model") ?? "", Get("session") ?? ""));
                }
            }
            return list;
        }
        catch (Exception) { return Array.Empty<Coordinator>(); }
    }
}

public static class Processes
{
    /** The copilot processes of this machine with their command lines (Windows: the WMI process list; elsewhere the process table alone). */
    public static IReadOnlyList<CopilotProcess> Copilot()
    {
        var list = new List<CopilotProcess>();
        if (OperatingSystem.IsWindows())
        {
            try
            {
                using var search = new System.Management.ManagementObjectSearcher("SELECT ProcessId, ParentProcessId, CreationDate, ExecutablePath, CommandLine FROM Win32_Process WHERE Name='copilot.exe'");
                foreach (var item in search.Get())
                {
                    var pid = Convert.ToInt32(item["ProcessId"]);
                    list.Add(new CopilotProcess(pid, Convert.ToInt32(item["ParentProcessId"]),
                        item["CreationDate"] is DateTime created ? created : null,
                        item["ExecutablePath"]?.ToString() ?? "", item["CommandLine"]?.ToString() ?? ""));
                }
                return list;
            }
            catch (Exception) { return list; }
        }
        foreach (var process in Process.GetProcessesByName("copilot"))
        {
            DateTime? started = null;
            try { started = process.StartTime; } catch (Exception) { }
            list.Add(new CopilotProcess(process.Id, 0, started, "", ""));
        }
        return list;
    }
}

/** The control of the coordinators through the scripts of ecosystem-ops beside the registry: the resume, and the park of a planned stop. */
public static class CoordinatorControl
{
    public static string OpsFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ollama-cloud");
    public static bool Parked => File.Exists(Path.Combine(OpsFolder, "coordinators-parked"));

    private static string Script(string name)
    {
        var beside = Path.Combine(OpsFolder, name);
        if (File.Exists(beside)) return beside;
        var checkout = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "ecosystem-work", "ecosystem-ops", "tools", name);
        return File.Exists(checkout) ? checkout : beside;
    }

    /** Runs one of the scripts hidden and returns its last lines. */
    public static async Task<string> RunAsync(string fileName, string arguments, int timeoutSeconds = 90)
    {
        var info = new ProcessStartInfo(fileName, arguments) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        using var process = Process.Start(info)!;
        var output = new StringBuilder();
        process.OutputDataReceived += (_, e) => { if (e.Data is not null) lock (output) output.AppendLine(e.Data); };
        process.ErrorDataReceived += (_, e) => { if (e.Data is not null) lock (output) output.AppendLine(e.Data); };
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(timeoutSeconds));
        try { await process.WaitForExitAsync(stop.Token); } catch (OperationCanceledException) { try { process.Kill(); } catch (Exception) { } }
        string lines;
        lock (output) lines = output.ToString().Trim();
        var tail = lines.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => l.Trim()).Where(l => l.Length > 0).TakeLast(4);
        return string.Join(" | ", tail);
    }

    /** Resumes the coordinator without a live process, in its own tab (tools\resume-coordinators.ps1 -Which <name>: the same checks as the sign-in). */
    public static Task<string> ResumeAsync(string name) =>
        RunAsync("powershell.exe", $"-NoProfile -ExecutionPolicy Bypass -File \"{Script("resume-coordinators.ps1")}\" -Which {name}");

    /** Parks the coordinators of a planned stop (tools\laptop_heartbeat.py park: the workstation watch raises no coordinator alarm until a resume). */
    public static Task<string> ParkAsync() =>
        RunAsync("python", $"\"{Script("laptop_heartbeat.py")}\" park", 30);
}
