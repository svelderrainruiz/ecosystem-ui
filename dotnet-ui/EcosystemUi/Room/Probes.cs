using System.Diagnostics;
using System.Globalization;
using System.Text.Json;

namespace EcosystemUi.Room;

/** What the model server of a machine answers: the models it serves and the ones running now; null when it does not answer. */
public sealed record ModelAnswer(IReadOnlyList<string> Served, IReadOnlyList<string> Running);

/** One sample of the graphics processor of this machine; null when no reader answers (no NVIDIA tool, no processor of that kind). */
public sealed record GpuSample(string Model, double Temperature, double UsePercent, double UsedMb, double TotalMb, double Power);

public static class Probes
{
    /** Asks `/api/tags` and `/api/ps` of an Ollama server; a server that does not answer within the timeout is down. */
    public static async Task<ModelAnswer?> ModelAsync(string url, TimeSpan timeout, CancellationToken cancellation)
    {
        try
        {
            using var client = new HttpClient { Timeout = timeout };
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
            stop.CancelAfter(timeout);
            var served = await Names(client, url + "/api/tags", stop.Token);
            var running = await Names(client, url + "/api/ps", stop.Token);
            if (served is null && running is null) return null;
            return new ModelAnswer(served ?? [], running ?? []);
        }
        catch (Exception) { return null; }
    }

    /** Asks `/api/tags` and `/api/ps` of an Ollama server that listens on the loopback of another machine, over ssh (`ssh -o BatchMode=yes <alias> curl -s <url>`); null when the alias or the server does not answer within the timeout. */
    public static async Task<ModelAnswer?> ModelOverSshAsync(string alias, string url, TimeSpan timeout, CancellationToken cancellation)
    {
        if (alias.Length == 0) return null;
        try
        {
            var seconds = Math.Max(1, (int)timeout.TotalSeconds);
            var info = new ProcessStartInfo("ssh", $"-o BatchMode=yes -o ConnectTimeout={seconds} -o StrictHostKeyChecking=accept-new {alias} curl -s --max-time {seconds} {url}/api/tags && echo && curl -s --max-time {seconds} {url}/api/ps") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
            using var process = Process.Start(info);
            if (process is null) return null;
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
            stop.CancelAfter(timeout + TimeSpan.FromSeconds(2));
            var output = await process.StandardOutput.ReadToEndAsync(stop.Token);
            await process.WaitForExitAsync(stop.Token);
            var parts = output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            var served = parts.Length > 0 ? Names(parts[0]) : null;
            var running = parts.Length > 1 ? Names(parts[1]) : null;
            if (served is null && running is null) return null;
            return new ModelAnswer(served ?? [], running ?? []);
        }
        catch (Exception) { return null; }
    }

    private static List<string>? Names(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            var names = new List<string>();
            foreach (var model in document.RootElement.GetProperty("models").EnumerateArray())
                if (model.TryGetProperty("name", out var name)) names.Add(name.ToString());
            return names;
        }
        catch (Exception) { return null; }
    }

    private static async Task<List<string>?> Names(HttpClient client, string url, CancellationToken cancellation)
    {
        try
        {
            using var answer = await client.GetAsync(url, cancellation);
            if (!answer.IsSuccessStatusCode) return null;
            return Names(await answer.Content.ReadAsStringAsync(cancellation));
        }
        catch (Exception) { return null; }
    }

    /** Reads the graphics processor with the NVIDIA tool (`temperature.gpu, utilization.gpu, memory.used, memory.total, power.draw`); one sample, at most 4 s. */
    public static async Task<GpuSample?> GpuAsync(CancellationToken cancellation)
    {
        try
        {
            var info = new ProcessStartInfo("nvidia-smi", "--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw --format=csv,noheader,nounits") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
            using var process = Process.Start(info);
            if (process is null) return null;
            var output = await process.StandardOutput.ReadToEndAsync(cancellation);
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
            stop.CancelAfter(TimeSpan.FromSeconds(4));
            await process.WaitForExitAsync(stop.Token);
            var line = output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault();
            if (line is null) return null;
            var parts = line.Split(',', StringSplitOptions.TrimEntries);
            if (parts.Length < 6) return null;
            return new GpuSample(parts[0], Number(parts[1]), Number(parts[2]), Number(parts[3]), Number(parts[4]), Number(parts[5]));
        }
        catch (Exception) { return null; }
    }

    private static double Number(string text) => double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) ? value : 0;
}
