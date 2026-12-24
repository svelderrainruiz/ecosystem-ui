using System.Globalization;
using System.Text.RegularExpressions;
using EcosystemUi.Coordinators;
using EcosystemUi.Facts;

namespace EcosystemUi.Room;

/** One cell of the machines table: its text (a quantity, a state word, or `value ≤ limit` with a verdict), its verdict lamp (G OK, A WARN, R DOWN, N no verdict, S stale) and the facts of its Details. */
public sealed record Cell(string Text, char Verdict, IReadOnlyList<string> Details);

/** The state of one machine as the table of Zone State shows it: one cell per column. */
public sealed record MachineState(MachineRecord Record, Cell State, Cell Cpu, Cell Memory, Cell Gpu, Cell Disk, Cell Model, Cell Workers, Cell Runner);

public static partial class MachineStates
{
    private const double GpuBound = 85;
    private static readonly Cell NotRead = new("NOT READ", 'N', []);

    [GeneratedRegex(@"([\d.]+)(?: GB| GiB)? / ([\d.]+) (?:GB|GiB) used \((\d+) %(?:; limit (\d+) %)?\)", RegexOptions.CultureInvariant)]
    private static partial Regex MemoryForm();
    [GeneratedRegex(@"(.+?); (\d+) degC; (\d+) %(?: use)?; (\d+(?:\.\d+)?) (MB|GB) / (\d+(?:\.\d+)?) (MB|GB); ([\d.]+) W", RegexOptions.CultureInvariant)]
    private static partial Regex GpuForm();
    [GeneratedRegex(@"(.+?); (\d+) threads; load ([\d.]+) ([\d.]+) ([\d.]+); (\d+) degC(?: \(limit (\d+)\))?", RegexOptions.CultureInvariant)]
    private static partial Regex CpuForm();
    [GeneratedRegex(@"cpu (\d+); gpu (\d+)(?:; \w+ (\d+) degC \(limit (\d+)\))?", RegexOptions.CultureInvariant)]
    private static partial Regex TemperaturesForm();
    [GeneratedRegex(@"(\d+) % used", RegexOptions.CultureInvariant)]
    private static partial Regex UsedForm();
    [GeneratedRegex(@"runs waiting for a runner: (\d+)", RegexOptions.CultureInvariant)]
    private static partial Regex WaitingForm();
    [GeneratedRegex(@"host: up since (\S+ \S+?) \(([^)]*)\)", RegexOptions.CultureInvariant)]
    private static partial Regex HostForm();
    [GeneratedRegex(@"^([A-Z]):? ([\d.]+) GB free of ([\d.]+) GB$", RegexOptions.CultureInvariant)]
    private static partial Regex LocalDiskForm();

    /** Builds the row of one machine from the frame (the facts of its group), the samples of this machine and the probes; a fact the frame does not hold is NOT READ. */
    public static MachineState Build(MachineRecord record, Reading? reading, LocalSample? local, GpuSample? gpu, ModelAnswer? model, bool modelAnswered, DateTimeOffset now, IReadOnlyList<Coordinator> registry, int live)
    {
        var facts = reading is null ? [] : reading.Facts.Where(f => f.Group == record.FrameGroup && record.FrameGroup.Length > 0).ToList();
        var read = now.ToString("HH:mm:ss", CultureInfo.InvariantCulture);
        var isHere = record.Name == Machines.ThisMachine;
        var stale = reading is null || (reading.AgeSeconds is double age && age > 60);
        var state = isHere ? new Cell($"up · read {read}", 'G', ["the machine that shows the room; its samples are read in process"])
            : modelAnswered || facts.Count > 0 ? new Cell($"{(stale ? "stale" : "up")} · read {read}", stale ? 'S' : 'G', [])
            : RunnerOnline(reading, record) ? new Cell($"up · read {read} · model NOT READ", 'A', [$"the model server of {record.Name} does not answer; its runner is online"])
            : new Cell($"down · no answer {read}", 'R', [$"no answer from {record.Name} and no fact of the frame"]);
        return new MachineState(record, state,
            Cpu(facts, local, isHere), Memory(facts, local, isHere), Gpu(facts, gpu, isHere), Disk(facts, local, isHere),
            Model(model, modelAnswered, record, isHere), Workers(facts, reading, record, isHere), Runner(reading, record, isHere));
    }

    private static bool RunnerOnline(Reading? reading, MachineRecord record)
    {
        var developer = reading is null ? null : reading.Facts.FirstOrDefault(f => f.Group == "developer" && f.Name.StartsWith("what a developer can do now"))?.Text;
        return developer is not null && record.RunnerLabels.Any(label => developer.Contains($"{label} online", StringComparison.Ordinal));
    }

    private static string? Fact(IReadOnlyList<FactRow> facts, string name) => facts.FirstOrDefault(f => f.Name == name)?.Text;

    private static Cell Cpu(IReadOnlyList<FactRow> facts, LocalSample? local, bool isHere)
    {
        if (isHere)
        {
            if (local is null || local.CpuPercent is not double cpuLoad) return new Cell("measuring", 'N', []);
            return new Cell($"{cpuLoad:F0} % load", cpuLoad >= 90 ? 'R' : cpuLoad >= 70 ? 'A' : 'G', [$"load {cpuLoad:F1} % · bounds 70 % WARN, 90 % DOWN"]);
        }
        var cpu = Fact(facts, "cpu");
        var temperatures = Fact(facts, "temperatures");
        var load = cpu is null ? null : CpuForm().Match(cpu) is { Success: true } m ? m : null;
        var heat = temperatures is null ? null : TemperaturesForm().Match(temperatures) is { Success: true } t ? t : null;
        if (load is null && heat is null) return NotRead;
        var temperature = heat?.Groups[1].Value;
        var limit = heat?.Groups[4].Value is { Length: > 0 } l ? l : "85";
        var threads = load is null ? 0 : Num(load.Groups[2].Value);
        var loadPercent = load is null || threads <= 0 ? (double?)null : 100 * Num(load.Groups[3].Value) / threads;
        var loadText = loadPercent is null ? "" : $"{loadPercent:F0} % load";
        var loadDetail = load is null ? "" : $"{load.Groups[3].Value} of {threads:F0} threads over 1 min";
        var limitValue = double.Parse(limit, CultureInfo.InvariantCulture);
        var heatText = temperature is null ? "" : $"{temperature} degC {(double.Parse(temperature, CultureInfo.InvariantCulture) >= limitValue ? ">" : "≤")} {limit}";
        var verdict = temperature is not null && double.Parse(temperature, CultureInfo.InvariantCulture) >= limitValue ? 'A' : 'G';
        var details = new List<string>();
        if (load is not null) details.Add(loadDetail);
        details.Add(cpu ?? "cpu: NOT READ");
        details.Add(temperatures ?? "temperatures: NOT READ");
        return new Cell(string.Join(" · ", new[] { loadText, heatText }.Where(s => s.Length > 0)) + (temperature is null ? "" : $" {Word(verdict)}"), temperature is null ? 'N' : verdict, details);
    }

    private static Cell Memory(IReadOnlyList<FactRow> facts, LocalSample? local, bool isHere)
    {
        if (isHere)
        {
            if (local is null || local.MemoryUsedGb is not double usedGb || local.MemoryTotalGb is not double totalGb || totalGb <= 0) return new Cell("measuring", 'N', []);
            return MemoryCell(usedGb, totalGb, 100 * usedGb / totalGb, 90);
        }
        var memory = Fact(facts, "memory");
        var match = memory is null ? null : MemoryForm().Match(memory) is { Success: true } m ? m : null;
        if (match is null) return NotRead;
        var used = double.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
        var total = double.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture);
        var percent = double.Parse(match.Groups[3].Value, CultureInfo.InvariantCulture);
        var limit = match.Groups[4].Value is { Length: > 0 } l ? double.Parse(l, CultureInfo.InvariantCulture) : 90;
        return MemoryCell(used, total, percent, limit);
    }

    private static Cell MemoryCell(double used, double total, double percent, double limit)
    {
        var verdict = percent >= limit ? 'A' : 'G';
        return new Cell($"{used:F0} GB of {total:F0} GB · {percent:F0} % ≤ {limit:F0} % {Word(verdict)}", verdict, [$"{used:F1} GB used of {total:F1} GB · limit {limit:F0} %"]);
    }

    private static Cell Gpu(IReadOnlyList<FactRow> facts, GpuSample? gpu, bool isHere)
    {
        double temperature, use, usedMb, totalMb, power;
        string model;
        if (isHere)
        {
            if (gpu is null) return new Cell("NOT READ", 'N', ["no graphics processor reader answers on this machine"]);
            (model, temperature, use, usedMb, totalMb, power) = (gpu.Model, gpu.Temperature, gpu.UsePercent, gpu.UsedMb, gpu.TotalMb, gpu.Power);
        }
        else
        {
            var text = Fact(facts, "gpu");
            var match = text is null ? null : GpuForm().Match(text) is { Success: true } m ? m : null;
            if (match is null) return NotRead;
            model = match.Groups[1].Value;
            temperature = Num(match.Groups[2].Value);
            use = Num(match.Groups[3].Value);
            usedMb = Num(match.Groups[4].Value) * (match.Groups[5].Value == "GB" ? 1000 : 1);
            totalMb = Num(match.Groups[6].Value) * (match.Groups[7].Value == "GB" ? 1000 : 1);
            power = Num(match.Groups[8].Value);
        }
        var verdict = temperature >= GpuBound ? 'A' : 'G';
        return new Cell($"{temperature:F0} degC ≤ {GpuBound:F0} {Word(verdict)} · {use:F0} % · {usedMb:F0} MB of {totalMb:F0} MB · {power:F0} W", verdict, [model, $"bound {GpuBound:F0} degC (the lane's bound for every processor)"]);
    }

    private static Cell Disk(IReadOnlyList<FactRow> facts, LocalSample? local, bool isHere)
    {
        if (isHere)
        {
            var match = local?.Disk is string disk ? LocalDiskForm().Match(disk) : null;
            if (match is null || !match.Success) return new Cell(local?.Disk ?? "NOT READ", 'N', []);
            var freeGb = Num(match.Groups[2].Value);
            var totalGb = Num(match.Groups[3].Value);
            var free = totalGb > 0 ? 100 * freeGb / totalGb : 0;
            var localVerdict = free < 5 ? 'R' : free < 15 ? 'A' : 'G';
            return new Cell($"{match.Groups[1].Value}: {free:F0} % free {Word(localVerdict)}", localVerdict, [local!.Disk!, "bounds 15 % free WARN, 5 % free DOWN"]);
        }
        var disks = facts.Where(f => f.Name.StartsWith("disk ", StringComparison.Ordinal)).ToList();
        if (disks.Count == 0) return NotRead;
        var used = disks.SelectMany(d => UsedForm().Matches(d.Text).Select(m => double.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture))).DefaultIfEmpty(-1).Max();
        var diskVerdict = used < 0 ? 'N' : used >= 95 ? 'R' : used >= 90 ? 'A' : 'G';
        return new Cell($"{disks.Count} disks · {(used < 0 ? "no volume read" : $"{used:F0} % used {Word(diskVerdict)}")}", diskVerdict, [$"{disks.Count} disks by serial number", "limit 90 % used (WARN), 95 % used (DOWN)"]);
    }

    private static Cell Model(ModelAnswer? model, bool answered, MachineRecord record, bool isHere)
    {
        if (isHere && (!answered || model is null)) return new Cell("NOT READ", 'N', [$"the model server of this machine does not answer at {record.ModelUrl}"]);
        if (!answered || model is null) return new Cell("NOT READ", 'N', [$"the model server of {record.Name} listens on its loopback; the room reaches it over ssh ({(record.SshAlias.Length > 0 ? record.SshAlias : "no ssh alias in the record")})"]);
        var running = model.Running.Count > 0 ? string.Join(", ", model.Running) : "none running";
        return new Cell(model.Running.Count > 0 ? $"{running} running" : $"{running} · {model.Served.Count} installed", model.Running.Count > 0 ? 'G' : 'N', [$"{model.Served.Count} installed: {string.Join(", ", model.Served)}"]);
    }

    private static Cell Workers(IReadOnlyList<FactRow> facts, Reading? reading, MachineRecord record, bool isHere)
    {
        if (isHere) return new Cell("none", 'N', ["this machine hosts no worker"]);
        var developer = reading is null ? null : reading.Facts.FirstOrDefault(f => f.Group == "developer" && f.Name.StartsWith("what a developer can do now"))?.Text;
        if (developer is null) return NotRead;
        var states = LabelStates(developer);
        var stopped = 0; var running = 0;
        foreach (var label in record.RunnerLabels)
        {
            if (!states.TryGetValue(label, out var state)) continue;
            if (!state.Online) stopped++;
            else running++;
        }
        return new Cell($"{running} running · {stopped} stopped", running > 0 ? 'G' : 'N', [developer, $"the workers of this machine are its runner containers: {string.Join(", ", record.RunnerLabels)}"]);
    }

    private static Cell Runner(Reading? reading, MachineRecord record, bool isHere)
    {
        if (isHere) return new Cell("none", 'N', ["this machine reaches no worker by labels"]);
        var developer = reading is null ? null : reading.Facts.FirstOrDefault(f => f.Group == "developer" && f.Name.StartsWith("what a developer can do now"))?.Text;
        if (developer is null) return NotRead;
        var waiting = WaitingForm().Match(developer) is { Success: true } w ? w.Groups[1].Value : "0";
        var states = LabelStates(developer);
        var words = new List<string>();
        var verdict = 'G';
        foreach (var label in record.RunnerLabels)
        {
            if (!states.TryGetValue(label, out var state)) { words.Add($"{label} NOT READ"); verdict = 'N'; continue; }
            if (!state.Online) verdict = 'R';
            words.Add(state.Online ? $"{label} online · {(state.Busy ? "busy" : "idle")}" : $"{label} offline");
        }
        return new Cell($"{string.Join(" · ", words)} · {waiting} runs waiting", verdict, [developer]);
    }

    /** The state of every runner label of the developer fact (`<label> offline|online busy=<true|false>`), by label. */
    [GeneratedRegex(@"(?<!\S)(\S+) (offline|online) busy=(true|false)", RegexOptions.CultureInvariant)]
    private static partial Regex LabelForm();

    private static Dictionary<string, (bool Online, bool Busy)> LabelStates(string developer)
    {
        var states = new Dictionary<string, (bool Online, bool Busy)>(StringComparer.Ordinal);
        foreach (Match match in LabelForm().Matches(developer))
            states[match.Groups[1].Value] = (match.Groups[2].Value == "online", match.Groups[3].Value == "true");
        return states;
    }

    private static string Word(char verdict) => verdict switch { 'G' => "OK", 'A' => "WARN", 'R' => "DOWN", _ => "" };

    private static string Number(string text) => Num(text).ToString("0.#", CultureInfo.InvariantCulture);
    private static double Num(string text) => double.Parse(Regex.Match(text, @"\d+(\.\d+)?").Value, CultureInfo.InvariantCulture);
}
