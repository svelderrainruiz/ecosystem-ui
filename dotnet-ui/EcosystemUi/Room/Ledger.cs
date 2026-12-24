using System.Globalization;
using System.Text.Json;

namespace EcosystemUi.Room;

/** One requirement of the ledger at its latest state (the last line of its number). */
public sealed record Requirement(int Number, string Text, string State, string? Worker, string? Model, long? Run, string? Note, DateTimeOffset? Time);

/** One decision the lead recorded: when, what (at most one line), the grant it cites and its identifier. */
public sealed record LeadDecision(string Id, DateTimeOffset At, string Decision, string Grant);

public enum LedgerState { Read, Missing, Corrupt }

/** A reading of a ledger file of the ecosystem-ops checkout: the rows, or why they could not be read (the caller keeps the last good rows). */
public sealed record LedgerReading(LedgerState State, IReadOnlyList<Requirement> Rows, string? Error, int BadLine, DateTimeOffset ReadAt)
{
    public int Count(string state) => Rows.Count(r => r.State == state);
}

public static class Ledgers
{
    public static readonly string[] States = ["pending", "working", "done", "failed"];

    /** The ecosystem-ops checkout the room reads: ECOSYSTEM_OPS_HOME, else the folder `ecosystem-ops` beside the root of the room's repository. */
    public static string OpsHome(string root)
    {
        var home = Environment.GetEnvironmentVariable("ECOSYSTEM_OPS_HOME");
        if (home is not null && Directory.Exists(home)) return home;
        var beside = Path.Combine(Path.GetDirectoryName(root)!, "ecosystem-ops");
        return Directory.Exists(beside) ? beside : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "ecosystem-work", "ecosystem-ops");
    }

    /** Reads `requirements/queue.jsonl`: one line per change, the last line of a number is its state; a corrupt line is counted and skipped, and every valid line is read. */
    public static LedgerReading ReadQueue(string path)
    {
        if (!File.Exists(path)) return new LedgerReading(LedgerState.Missing, [], "queue file missing", 0, DateTimeOffset.Now);
        var rows = new SortedDictionary<int, Requirement>();
        var number = 0;
        var corrupt = 0;
        var firstCorrupt = 0;
        string[] lines;
        try { lines = File.ReadAllLines(path); }
        catch (Exception error) { return new LedgerReading(LedgerState.Missing, [], error.Message, 0, DateTimeOffset.Now); }
        foreach (var line in lines)
        {
            number++;
            if (line.Trim().Length == 0) continue;
            try
            {
                using var document = JsonDocument.Parse(line);
                var element = document.RootElement;
                var state = Text(element, "state");
                if (!element.TryGetProperty("n", out var n) || !n.TryGetInt32(out var value) || !States.Contains(state))
                {
                    corrupt++;
                    firstCorrupt = firstCorrupt == 0 ? number : firstCorrupt;
                    continue;
                }
                rows[value] = new Requirement(value, Text(element, "text"), state, Optional(element, "worker"), Optional(element, "model"),
                    element.TryGetProperty("run", out var run) && run.ValueKind == JsonValueKind.Number ? run.GetInt64() : null,
                    Optional(element, "note"), Time(element, "time"));
            }
            catch (JsonException) { corrupt++; firstCorrupt = firstCorrupt == 0 ? number : firstCorrupt; }
            catch (FormatException) { corrupt++; firstCorrupt = firstCorrupt == 0 ? number : firstCorrupt; }
        }
        if (corrupt == 0) return new LedgerReading(LedgerState.Read, rows.Values.ToList(), null, 0, DateTimeOffset.Now);
        return new LedgerReading(LedgerState.Corrupt, rows.Values.ToList(), $"{corrupt} corrupt line{(corrupt == 1 ? "" : "s")}, the first at line {firstCorrupt}", firstCorrupt, DateTimeOffset.Now);
    }

    /** Reads `requirements/decisions.jsonl` (at, decision, grant, id); an absent file is an empty day, not an error. */
    public static IReadOnlyList<LeadDecision> ReadDecisions(string path)
    {
        var decisions = new List<LeadDecision>();
        if (!File.Exists(path)) return decisions;
        foreach (var line in File.ReadAllLines(path))
        {
            if (line.Trim().Length == 0) continue;
            try
            {
                using var document = JsonDocument.Parse(line);
                var element = document.RootElement;
                var at = Time(element, "at");
                if (at is null || Text(element, "decision").Length == 0) continue;
                decisions.Add(new LeadDecision(Text(element, "id"), at.Value, Text(element, "decision"), Text(element, "grant")));
            }
            catch (Exception) { }
        }
        return decisions;
    }

    private static string Text(JsonElement element, string name) => element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.ToString() : "";

    private static string? Optional(JsonElement element, string name) => element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.ToString() : null;

    /** An ISO 8601 time with or without seconds (`2026-12-24T21:12+01:00`); null when absent or unreadable. */
    public static DateTimeOffset? Time(JsonElement element, string name)
    {
        if (element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String &&
            DateTimeOffset.TryParse(value.ToString(), CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)) return time;
        return null;
    }
}
