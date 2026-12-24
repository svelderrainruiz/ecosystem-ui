using System.Text.Json;

namespace EcosystemUi.Room;

/** One machine of the lane as the room names it: a label, its function, the group of the gateway frame that carries its facts, its address, its ssh alias, its runner labels and the address of its model server. */
public sealed record MachineRecord(string Name, string Function, string FrameGroup, string Address, string SshAlias, string[] RunnerLabels, string ModelUrl);

/** The record of the lane's machines; a machine replaced or renamed is one change of this file, not of the room. */
public static class Machines
{
    public const string ThisMachine = "this machine";
    public static string DefaultPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EcosystemUi", "machines.json");
    private static IReadOnlyList<MachineRecord>? _cache;

    private static readonly MachineRecord[] Defaults =
    [
        new(ThisMachine, "coordinator host: the lead and its local model", "machine", "", "", [], Loopback(DefaultModelPort)),
        new("Lenovo P16", "judge and Linux workers", "workstation", "10.211.0.1", "workstation", ["dx-laptop"], Loopback(LaneModelPort)),
        new("older Lenovo", "Windows runner host", "", "192.168.2.10", "", ["older-lenovo"], Loopback(LaneModelPort)),
    ];

    /** The port of the model server of this machine and the port the lane's runbook gives every other machine (`runbooks/judge-host.md`); each server listens on the loopback of its machine. */
    public const int DefaultModelPort = 11434;
    public const int LaneModelPort = 11438;

    private static string Loopback(int port) => $"http://{System.Net.IPAddress.Loopback}:{port}";

    /** The record; written with the lane's three machines when the file is absent, so that the first run shows every machine. */
    public static IReadOnlyList<MachineRecord> Load()
    {
        if (_cache is not null) return _cache;
        var path = DefaultPath;
        if (!File.Exists(path))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var options = new JsonSerializerOptions { WriteIndented = true };
            File.WriteAllText(path, JsonSerializer.Serialize(Defaults.Select(ToDocument), options));
            _cache = Defaults;
            return _cache;
        }
        try
        {
            using var document = JsonDocument.Parse(File.ReadAllText(path));
            var records = new List<MachineRecord>();
            foreach (var element in document.RootElement.EnumerateArray())
            {
                var record = new MachineRecord(
                    Text(element, "name"), Text(element, "function"), Text(element, "frameGroup"), Text(element, "address"), Text(element, "sshAlias"),
                    element.TryGetProperty("runnerLabels", out var labels) ? labels.EnumerateArray().Select(l => l.ToString()).ToArray() : [],
                    Text(element, "modelUrl"));
                if (record.Name.Length > 0) records.Add(record);
            }
            _cache = records.Count > 0 ? records : Defaults;
        }
        catch (Exception) { _cache = Defaults; }
        return _cache;
    }

    private static string Text(JsonElement element, string name) => element.TryGetProperty(name, out var value) ? value.ToString() : "";

    private static object ToDocument(MachineRecord record) => new { name = record.Name, function = record.Function, frameGroup = record.FrameGroup, address = record.Address, sshAlias = record.SshAlias, runnerLabels = record.RunnerLabels, modelUrl = record.ModelUrl };

    public static MachineRecord? ByName(string name) => Load().FirstOrDefault(m => m.Name == name);
}
