using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using EcosystemUi.Coordinators;

namespace EcosystemUi.Room;

/** The orders of Zone Control that reach a machine or a paid session: Shutdown (the lane's script) and Start paid session (the lane's launcher); each returns its receipts. */
public static class Actions
{
    private const int Timeout = 900;

    /** Runs `tools/shutdown_lenovos.ps1 -Confirmed` of the ecosystem-ops checkout and reads its `RECEIPT` lines: one receipt per machine (DONE when the order was given, FAILED with the script's reason otherwise). */
    public static async Task<IReadOnlyList<Receipt>> ShutdownAsync(string opsHome, CancellationToken cancellation)
    {
        var script = Path.Combine(opsHome, "tools", "shutdown_lenovos.ps1");
        if (!File.Exists(script)) return [new Receipt(ReceiptState.Failed, DateTimeOffset.Now, $"shutdown script missing: {script}")];
        var output = await RunAsync("powershell.exe", $"-NoProfile -ExecutionPolicy RemoteSigned -File \"{script}\" -Confirmed", opsHome, cancellation);
        var receipts = new List<Receipt>();
        foreach (var line in output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (!line.StartsWith("RECEIPT ", StringComparison.Ordinal)) continue;
            try
            {
                using var document = JsonDocument.Parse(line["RECEIPT ".Length..]);
                var element = document.RootElement;
                var given = element.TryGetProperty("given", out var g) && g.ValueKind == JsonValueKind.True;
                var machine = Text(element, "machine");
                var message = Text(element, "message");
                var alreadyDown = !given && message.StartsWith("DOWN", StringComparison.Ordinal);
                var state = given ? ReceiptState.Done : alreadyDown ? ReceiptState.AlreadyDown : ReceiptState.Failed;
                receipts.Add(new Receipt(state, DateTimeOffset.Now, $"{machine}: {(given ? "order given, workers stopped first" : alreadyDown ? $"already down, nothing ordered ({message.Substring(5).Trim()})" : message)}"));
            }
            catch (JsonException) { receipts.Add(new Receipt(ReceiptState.Failed, DateTimeOffset.Now, line)); }
        }
        if (receipts.Count == 0) receipts.Add(new Receipt(ReceiptState.Failed, DateTimeOffset.Now, $"no receipt: {Tail(output)}"));
        return receipts;
    }

    /** Starts the paid session with the lane's launcher (`start-coordinator.ps1 -Which paid -Config coordinators-paid.json -Fresh`); DONE when its copilot process is alive, FAILED with the launcher's last lines otherwise. */
    public static async Task<Receipt> StartPaidAsync(string opsHome, IReadOnlyList<Coordinator> paid, CancellationToken cancellation)
    {
        if (paid.Count == 0) return new Receipt(ReceiptState.Failed, DateTimeOffset.Now, "no paid session in its registry (coordinators-paid.json)");
        var config = Path.Combine(CoordinatorControl.OpsFolder, "coordinators-paid.json");
        var script = Path.Combine(opsHome, "tools", "start-coordinator.ps1");
        if (!File.Exists(script)) return new Receipt(ReceiptState.Failed, DateTimeOffset.Now, $"launcher missing: {script}");
        var output = await RunAsync("powershell.exe", $"-NoProfile -ExecutionPolicy RemoteSigned -File \"{script}\" -Which paid -Config \"{config}\" -Fresh", opsHome, cancellation, 120);
        for (var i = 0; i < 10; i++)
        {
            await Task.Delay(TimeSpan.FromSeconds(3), cancellation);
            var live = await Task.Run(() => Processes.Copilot(), cancellation);
            if (live.Any(p => paid.Any(c => p.CommandLine.Contains($"--resume={c.Session}", StringComparison.Ordinal))))
                return new Receipt(ReceiptState.Done, DateTimeOffset.Now, "paid session started on the paid model; it is not on autopilot and costs while it runs");
        }
        return new Receipt(ReceiptState.Failed, DateTimeOffset.Now, $"no process of the paid session after the launcher: {Tail(output)}");
    }

    private static async Task<string> RunAsync(string fileName, string arguments, string workingDirectory, CancellationToken cancellation, int timeoutSeconds = Timeout)
    {
        var info = new ProcessStartInfo(fileName, arguments) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = workingDirectory };
        using var process = Process.Start(info)!;
        var output = new StringBuilder();
        process.OutputDataReceived += (_, e) => { if (e.Data is not null) lock (output) output.AppendLine(e.Data); };
        process.ErrorDataReceived += (_, e) => { if (e.Data is not null) lock (output) output.AppendLine(e.Data); };
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        stop.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));
        try { await process.WaitForExitAsync(stop.Token); }
        catch (OperationCanceledException) { try { process.Kill(); } catch (Exception) { } }
        lock (output) return output.ToString();
    }

    private static string Text(JsonElement element, string name) => element.TryGetProperty(name, out var value) ? value.ToString() : "";

    private static string Tail(string output) => string.Join(" | ", output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).TakeLast(3)).Cut(110);
}

internal static class StringCut
{
    public static string Cut(this string text, int length) => text.Length <= length ? text : text[..(length - 1)] + "…";
}
