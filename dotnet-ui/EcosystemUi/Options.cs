using System.Text.Json;

namespace EcosystemUi;

public sealed class Options
{
    public string Types { get; set; } = "";
    public string Version { get; set; } = "";
    public string? Reading { get; set; }
    public bool SelfTest { get; set; }

    /** Reads the command line; an unknown argument is an error. */
    public static Options Parse(string[] args)
    {
        var options = new Options();
        for (var i = 0; i < args.Length; i++)
        {
            switch (args[i])
            {
                case "--types": options.Types = Value(args, ref i); break;
                case "--version": options.Version = Value(args, ref i); break;
                case "--reading": options.Reading = Value(args, ref i); break;
                case "--selftest": options.SelfTest = true; break;
                default: throw new ArgumentException($"{args[i]}: unknown argument (known: --types <file>, --version <SemVer 2.0>, --reading <json>, --selftest)");
            }
        }
        return options;
    }

    private static string Value(string[] args, ref int i) => ++i < args.Length ? args[i] : throw new ArgumentException($"{args[i - 1]}: a value is missing");

    /** The folder that holds `types/types.json`: the given path, or the first parent folder of the application that holds it. */
    public string ResolveTypes()
    {
        if (Types.Length > 0) return Types;
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder is not null; folder = folder.Parent)
        {
            var candidate = Path.Combine(folder.FullName, "types", "types.json");
            if (File.Exists(candidate)) return candidate;
        }
        throw new FileNotFoundException("types/types.json: pass --types <file>");
    }

    /** The root of the repository: the parent folder of the folder `types` that holds the types file (two levels up from `types/types.json`, no relative step). */
    public string Root() => Path.GetDirectoryName(Path.GetDirectoryName(Path.GetFullPath(ResolveTypes()))!)!;

    /** The version shown on the indicator: the given SemVer 2.0, else the file VERSION of a stamped copy at the root, else the version of package.json at the root, else 0.0.0-dev. */
    public string ResolveVersion()
    {
        if (Version.Length > 0) return Version;
        var root = Root();
        var stamped = Path.Combine(root, "VERSION");
        if (File.Exists(stamped)) return File.ReadAllText(stamped).Trim();
        var package = Path.Combine(root, "package.json");
        if (File.Exists(package))
        {
            using var document = JsonDocument.Parse(File.ReadAllText(package));
            if (document.RootElement.TryGetProperty("version", out var value)) return value.ToString();
        }
        return "0.0.0-dev";
    }
}
