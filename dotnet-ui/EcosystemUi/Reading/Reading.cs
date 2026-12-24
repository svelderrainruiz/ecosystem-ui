using System.Globalization;
using System.Text.RegularExpressions;

namespace EcosystemUi.Facts;

/** The units of a quantity (Unit.ctl of the Reading): the words of the facts and their symbols map onto these. */
public enum Unit { None, Count, Percent, DegC, DegF, W, GB, MB, Gbps, Mbps, GBps, MBps, S, Min, H, D, Px }

public enum LimitKind { None, Maximum, Minimum }

/** A measured value (Quantity.ctl): the first number of a segment, its unit, and the segment as the facts script wrote it. */
public sealed record Quantity(double Value, Unit Unit, string Text);

/** A limit a segment states (Limit.ctl): a ceiling by the script's convention, and the state when the value breaks it. */
public sealed record Limit(LimitKind Kind, double Value, Unit Unit, char BrokenState);

/** One value segment of a fact (Entry.ctl): its key, its quantity and its limit. */
public sealed record Entry(string Key, Quantity Quantity, Limit Limit);

/** One fact line (Fact.ctl): group, name, the description in parentheses, the typed entries, and the state the line ends with. */
public sealed record FactRow(string Group, string Name, string Description, IReadOnlyList<Entry> Entries, char State, string Text);

/** One changed fact since the previous run (ChangeEntry.ctl). */
public sealed record ChangeEntry(string Name, string Before, string After);

/** The change line of the health row (Change.ctl): read or not, with the reason when it is not. */
public sealed record Change(bool Read, string Since, int Watched, int Changed, IReadOnlyList<ChangeEntry> Entries, string Reason);

/** A Reading: the banner (letter, why, time taken), the health row and the typed facts, parsed from the frame the status gateway serves. */
public sealed class Reading
{
    public string Letter { get; init; } = "";
    public string Why { get; init; } = "";
    public string? Taken { get; init; }
    public bool Stale { get; init; }
    public int GroupsRead { get; init; }
    public int GroupsTotal { get; init; }
    public int Seconds { get; init; }
    public int ExitCode { get; init; }
    public Change Change { get; init; } = new(false, "", 0, 0, Array.Empty<ChangeEntry>(), "");
    public IReadOnlyList<FactRow> Facts { get; init; } = Array.Empty<FactRow>();
    /** Per group: when its source last answered, as the stale suffix of its lines states it. */
    public IReadOnlyDictionary<string, string> Answers { get; init; } = new Dictionary<string, string>();
    public int PlainLines { get; init; }

    public string StateWord => Letter switch { "G" => "Green", "A" => "Amber", "R" => "Red", _ => "No reading" };

    private static readonly Regex HealthForm = new(@"^facts read (?<read>\d+) of (?<total>\d+) groups \| (?<seconds>\d+(?:\.\d+)?) seconds \| facts script exit (?<exit>-?\d+)(?: \| change: (?<change>.*))?$", RegexOptions.Compiled);
    private static readonly Regex ChangeNoneForm = new(@"^since the last run(?: \((?<since>\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2})\))?: no change in (?<watched>\d+) watched facts$", RegexOptions.Compiled);
    private static readonly Regex ChangeSomeForm = new(@"^since the last run(?: \((?<since>\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2})\))? ?: ?(?<changed>\d+) changed: (?<list>.*)$", RegexOptions.Compiled);
    private static readonly Regex ChangeEntryForm = new(@"^(?<name>.*?): (?<before>.*?) -> (?<after>.*)$", RegexOptions.Compiled);
    private static readonly Regex NumberTokenForm = new(@"^(?<value>-?\d+(?:\.\d+)?)(?<attached>[A-Za-z%])?$", RegexOptions.Compiled);
    private static readonly Regex PunctuationForm = new(@"^[(),;:]+|[(),;:]+$", RegexOptions.Compiled);
    private static readonly Regex UnclosedNumberForm = new(@"^(?<head>.*?)\((?<tail>\d[^()]*)$", RegexOptions.Compiled);
    private static readonly Regex BinaryUnitForm = new(@"\b(?<value>\d+(?:\.\d+)?) ?(?<unit>GiB|MiB)\b", RegexOptions.Compiled);
    private static readonly Regex BinaryPairForm = new(@"\b(?<a>\d+(?:\.\d+)?) ?/ ?(?<b>\d+(?:\.\d+)?) ?(?<unit>GiB|MiB)\b", RegexOptions.Compiled);

    /** The binary units of a script (GiB, MiB) are not units of measurement for the operator (24 December 2026): a byte count is shown in SI units, GB = 10^9 bytes and MB = 10^6 bytes, so the number is converted and the unit renamed. */
    internal static string NormalizeUnits(string text) => BinaryUnitForm.Replace(BinaryPairForm.Replace(text, p => SiText(p.Groups["a"].Value, p.Groups["unit"].Value) + " / " + SiText(p.Groups["b"].Value, p.Groups["unit"].Value)), m => SiText(m.Groups["value"].Value, m.Groups["unit"].Value));

    /** One byte count in SI units: GB above 10^9 bytes, else MB. */
    private static string SiText(string value, string unit)
    {
        var bytes = double.Parse(value, CultureInfo.InvariantCulture) * (unit == "GiB" ? 1073741824.0 : 1048576.0);
        return bytes >= 1e9 ? NumberText(Math.Round(bytes / 1e9, 1)) + " GB" : NumberText(Math.Round(bytes / 1e6, 1)) + " MB";
    }
    private static readonly Regex LimitForm = new(@"\blimit (?<value>\d+(?:\.\d+)?) *(?<unit>%|degC|degF|W|GB|MB|Gbps|Mbps|s|min|h|d)?", RegexOptions.Compiled);
    private static readonly Regex StaleAnswerForm = new(@"^stale \(answer (?<when>\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}), (?<age>[^()]*)\)?$", RegexOptions.Compiled);
    private static readonly Regex LetterForm = new(@"^[GAR]$", RegexOptions.Compiled);
    private static readonly Regex TakenClockForm = new(@"^(?<h>\d{2}):(?<m>\d{2}):(?<s>\d{2})(?<sign>[+-])(?<oh>\d{2}):(?<om>\d{2})$", RegexOptions.Compiled);

    private static readonly IReadOnlyDictionary<string, Unit> UnitWords = new Dictionary<string, Unit>(StringComparer.Ordinal)
    {
        ["%"] = Unit.Percent, ["degC"] = Unit.DegC, ["degF"] = Unit.DegF, ["W"] = Unit.W, ["GB"] = Unit.GB, ["MB"] = Unit.MB,
        ["Gbps"] = Unit.Gbps, ["Mbps"] = Unit.Mbps, ["GB/s"] = Unit.GBps, ["MB/s"] = Unit.MBps, ["s"] = Unit.S, ["min"] = Unit.Min, ["h"] = Unit.H, ["d"] = Unit.D, ["px"] = Unit.Px
    };

    /** The unit as the facts write it. */
    public static string UnitText(Unit unit) => unit switch
    {
        Unit.Percent => "%", Unit.DegC => "degC", Unit.DegF => "degF", Unit.W => "W", Unit.GB => "GB", Unit.MB => "MB",
        Unit.Gbps => "Gb/s", Unit.Mbps => "Mb/s", Unit.GBps => "GB/s", Unit.MBps => "MB/s", Unit.S => "s", Unit.Min => "min", Unit.H => "h", Unit.D => "d", Unit.Px => "px", _ => ""
    };

    /** A value as shown: at most two decimals, no trailing zeros. */
    public static string NumberText(double value) => value.ToString("0.##", CultureInfo.InvariantCulture);

    private static readonly Limit NoLimit = new(LimitKind.None, 0, Unit.None, 'G');
    /** Words that name no quantity; a key is never one of them. */
    private static readonly HashSet<string> StopWords = new(StringComparer.Ordinal) { "limit", "within", "no", "not", "than", "of", "the", "and", "since", "at", "on", "per", "for", "to", "from", "by", "with", "over", "under", "between", "until", "ago", "answer" };

    /** The age of the reading in seconds by the clock; null without a time. */
    public double? AgeSeconds
    {
        get
        {
            if (Taken is null) return null;
            var match = TakenClockForm.Match(Taken);
            if (!match.Success) return null;
            var sign = match.Groups["sign"].Value == "-" ? -1 : 1;
            var clock = new TimeSpan(int.Parse(match.Groups["h"].Value, CultureInfo.InvariantCulture), int.Parse(match.Groups["m"].Value, CultureInfo.InvariantCulture), int.Parse(match.Groups["s"].Value, CultureInfo.InvariantCulture));
            var offset = new TimeSpan(sign * int.Parse(match.Groups["oh"].Value, CultureInfo.InvariantCulture), sign * int.Parse(match.Groups["om"].Value, CultureInfo.InvariantCulture), 0);
            var age = (DateTime.UtcNow - (DateTime.Today + clock - offset)).TotalSeconds;
            if (age < -60) age += 86400;
            return age;
        }
    }

    /** Joins the continuation rows of the block to their row (the gateway wraps a long row and indents the continuation by four spaces). */
    private static List<string> JoinWrapped(IEnumerable<string> rows)
    {
        var joined = new List<string>();
        foreach (var row in rows)
        {
            if (row.StartsWith("    ", StringComparison.Ordinal) && joined.Count > 0) joined[^1] = joined[^1] + " " + row.Trim();
            else if (row.TrimEnd().Length > 0) joined.Add(row.TrimEnd());
        }
        return joined;
    }

    /** Splits a value on `;` (inside a parenthesis too: `3.8 / 61 GB used (6 %; limit 90 %)` gives its quantity, its percentage and its limit; a percentage in an unclosed parenthesis is its own segment, so the limit attaches to it). */
    internal static List<string> SplitSegments(string value)
    {
        var parts = new List<string>();
        foreach (var part in value.Split(';'))
        {
            var text = part.Trim().Trim('(', ')').Trim();
            var open = UnclosedNumberForm.Match(text);
            if (open.Success && FirstNumber(open.Groups["head"].Value).Value != 0)
            {
                var head = open.Groups["head"].Value.Trim();
                if (head.Length > 0) parts.Add(head);
                text = open.Groups["tail"].Value.Trim();
            }
            if (text.Length > 0) parts.Add(text);
        }
        return parts;
    }

    private static List<string> TokensOf(string text) => text.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(w => PunctuationForm.Replace(w, "")).Where(w => w.Length > 0).ToList();

    /** The first number of a text as a word and its unit (written after it or attached); a number with a letter attached has the unit none. */
    private static (double Value, Unit Unit) FirstNumber(string text)
    {
        var tokens = TokensOf(text);
        for (var i = 0; i < tokens.Count; i++)
        {
            var match = NumberTokenForm.Match(tokens[i]);
            if (!match.Success) continue;
            var attached = match.Groups["attached"].Success ? match.Groups["attached"].Value : "";
            var unitToken = attached.Length > 0 || i + 1 >= tokens.Count ? "" : tokens[i + 1] == "/" && i + 3 < tokens.Count ? tokens[i + 3] : tokens[i + 1];
            var unit = attached == "%" ? Unit.Percent : attached.Length > 0 ? Unit.None : UnitWords.TryGetValue(unitToken, out var word) ? word : Unit.None;
            return (double.Parse(match.Groups["value"].Value, CultureInfo.InvariantCulture), unit);
        }
        return (0, Unit.None);
    }

    /** The key of a segment: its last word that is purely alphabetic and neither a unit nor `limit`, else its first lower-case word. */
    private static string KeyOf(string text)
    {
        var words = TokensOf(text);
        for (var i = words.Count - 1; i >= 0; i--)
        {
            var w = words[i];
            if (w.All(char.IsLetter) && !UnitWords.ContainsKey(w) && !StopWords.Contains(w)) return w;
        }
        var first = words.Count > 0 ? words[0] : "";
        return words.Count > 1 && first.Length > 0 && char.IsLower(first[0]) ? first : "";
    }

    private static Entry ParseEntry(string text)
    {
        var limitMatch = LimitForm.Match(text);
        var limit = NoLimit;
        if (limitMatch.Success)
        {
            var unitText = limitMatch.Groups["unit"].Success ? limitMatch.Groups["unit"].Value : "";
            var unit = unitText.Length > 0 && UnitWords.TryGetValue(unitText, out var word) ? word : Unit.None;
            limit = new Limit(LimitKind.Maximum, double.Parse(limitMatch.Groups["value"].Value, CultureInfo.InvariantCulture), unit, 'A');
        }
        var (value, valueUnit) = FirstNumber(text);
        return new Entry(KeyOf(text), new Quantity(value, valueUnit, text), limit);
    }

    /** Parses a frame of the gateway: a length line, the letter, why, the time taken, the health row, then the fact lines. */
    public static Reading Parse(string frame)
    {
        var lines = JoinWrapped(frame.Replace("\r", "").Split('\n')).Select(NormalizeUnits).ToList();
        var i = 0;
        if (lines.Count > 0 && Regex.IsMatch(lines[0], @"^\d{4}$")) i++;
        var letter = "";
        var why = "";
        string? taken = null;
        if (i < lines.Count && LetterForm.IsMatch(lines[i])) letter = lines[i++].Trim();
        if (i < lines.Count && lines[i].Length > 0) why = lines[i++].Trim();
        if (i < lines.Count && lines[i].StartsWith("reading taken", StringComparison.Ordinal)) taken = lines[i++]["reading taken ".Length..].Trim();

        var facts = new List<FactRow>();
        var answers = new Dictionary<string, string>();
        int read = 0, total = 0, seconds = 0, exit = 0, plain = 0;
        Change change = new(false, "", 0, 0, Array.Empty<ChangeEntry>(), "no health row");
        for (; i < lines.Count; i++)
        {
            var line = lines[i].Trim();
            if (line.Length == 0) continue;
            if (line.StartsWith("facts read", StringComparison.Ordinal))
            {
                var health = HealthForm.Match(line);
                if (health.Success)
                {
                    read = int.Parse(health.Groups["read"].Value, CultureInfo.InvariantCulture);
                    total = int.Parse(health.Groups["total"].Value, CultureInfo.InvariantCulture);
                    seconds = (int)Math.Round(double.Parse(health.Groups["seconds"].Value, CultureInfo.InvariantCulture));
                    exit = int.Parse(health.Groups["exit"].Value, CultureInfo.InvariantCulture);
                    change = health.Groups["change"].Success ? ParseChange(health.Groups["change"].Value.Trim()) : new Change(false, "", 0, 0, Array.Empty<ChangeEntry>(), "no change line in the health row");
                }
                continue;
            }
            var fact = SplitFact(line);
            if (fact is null) { plain++; continue; }
            var (group, name, description, value) = fact.Value;
            var segments = SplitSegments(value);
            var state = 'N';
            var entries = new List<Entry>();
            foreach (var segment in segments)
            {
                var word = segment.Split(' ', '(')[0].ToLowerInvariant();
                if (word is "green" or "amber" or "red") { state = word[0] == 'g' ? 'G' : word[0] == 'a' ? 'A' : 'R'; continue; }
                if (word == "stale")
                {
                    var answer = StaleAnswerForm.Match(segment);
                    answers[group] = answer.Success ? $"{answer.Groups["when"].Value}, {answer.Groups["age"].Value}" : "time not stated";
                    continue;
                }
                if (word == "limit")
                {
                    if (entries.Count > 0) entries[^1] = entries[^1] with { Limit = ParseEntry(segment).Limit };
                    continue;
                }
                entries.Add(ParseEntry(segment));
            }
            facts.Add(new FactRow(group, name, description, entries, state, value));
        }
        return new Reading
        {
            Letter = letter, Why = why, Taken = taken, Stale = why.StartsWith("the reading is stale", StringComparison.Ordinal),
            GroupsRead = read, GroupsTotal = total, Seconds = seconds, ExitCode = exit, Change = change, Facts = facts, Answers = answers, PlainLines = plain
        };
    }

    private static Change ParseChange(string text)
    {
        var none = ChangeNoneForm.Match(text);
        if (none.Success) return new Change(true, none.Groups["since"].Success ? none.Groups["since"].Value : "", int.Parse(none.Groups["watched"].Value, CultureInfo.InvariantCulture), 0, Array.Empty<ChangeEntry>(), "");
        var some = ChangeSomeForm.Match(text);
        if (!some.Success) return new Change(false, "", 0, 0, Array.Empty<ChangeEntry>(), text);
        var entries = new List<ChangeEntry>();
        foreach (var item in some.Groups["list"].Value.Split(" ; ", StringSplitOptions.RemoveEmptyEntries))
        {
            var match = ChangeEntryForm.Match(item.Trim());
            entries.Add(match.Success ? new ChangeEntry(match.Groups["name"].Value, match.Groups["before"].Value, match.Groups["after"].Value) : new ChangeEntry(item.Trim(), "", ""));
        }
        return new Change(true, some.Groups["since"].Success ? some.Groups["since"].Value : "", 0, int.Parse(some.Groups["changed"].Value, CultureInfo.InvariantCulture), entries, "");
    }

    /** The fact row grammar of the script: `group | name (description): value` or `group | name: value`; null without the fact form. */
    private static (string Group, string Name, string Description, string Value)? SplitFact(string line)
    {
        var bar = line.IndexOf(" | ", StringComparison.Ordinal);
        if (bar < 0) return null;
        var rest = line[(bar + 3)..];
        var descEnd = rest.IndexOf("): ", StringComparison.Ordinal);
        string head, value;
        if (descEnd >= 0 && rest.AsSpan(0, descEnd).IndexOf('(') >= 0)
        {
            head = rest[..descEnd];
            value = rest[(descEnd + 3)..];
        }
        else
        {
            var colon = rest.IndexOf(": ", StringComparison.Ordinal);
            if (colon < 0) return null;
            head = rest[..colon];
            value = rest[(colon + 2)..];
        }
        head = head.TrimEnd();
        var open = head.IndexOf('(');
        var name = (open >= 0 ? head[..open] : head).Trim();
        if (name.Length == 0 || value.Trim().Length == 0) return null;
        return (line[..bar].Trim(), name, open >= 0 ? head[(open + 1)..].Trim() : "", value.Trim());
    }
}
