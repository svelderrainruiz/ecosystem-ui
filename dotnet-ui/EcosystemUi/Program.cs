using System.Text.Json;
using Avalonia;
using EcosystemUi.Contracts;

namespace EcosystemUi;

class Program
{
    // Initialization code. Don't use any Avalonia, third-party APIs or any
    // SynchronizationContext-reliant code before AppMain is called: things aren't initialized
    // yet and stuff might break.
    [STAThread]
    public static int Main(string[] args)
    {
        Options options;
        try
        {
            options = Options.Parse(args);
        }
        catch (ArgumentException error)
        {
            Console.Error.WriteLine(error.Message);
            return 2;
        }

        // The selftest runs without a window, on every platform that runs the .NET runtime.
        if (options.SelfTest)
        {
            try
            {
                var catalog = TypeCatalog.Load(options.ResolveTypes());
                var leaves = Leaves(catalog.Form("Reading")).ToList();
                var version = options.ResolveVersion();
                var valid = SemVer.IsValid(version);
                Console.WriteLine(JsonSerializer.Serialize(new
                {
                    schema = "ecosystem-ui/selftest@1",
                    types = catalog.Types.Count,
                    form = "Reading",
                    leaves = leaves.Count,
                    kinds = leaves.GroupBy(l => l.Kind).ToDictionary(g => g.Key, g => g.Count()),
                    root = options.Root(),
                    version,
                    semver = valid
                }, TypeModel.Json));
                return valid && leaves.Count > 0 ? 0 : 1;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                return 1;
            }
        }

        var catalog2 = TypeCatalog.Load(options.ResolveTypes());
        JsonElement? reading = null;
        if (options.Reading is not null)
        {
            var json = options.Reading.TrimStart().StartsWith('{') ? options.Reading : File.ReadAllText(options.Reading);
            using var document = JsonDocument.Parse(json);
            reading = document.RootElement.Clone();
        }
        var version2 = options.ResolveVersion();
        App.Start = () => new MainWindow(catalog2, version2, reading, options.Root());
        return BuildAvaloniaApp().StartWithClassicDesktopLifetime(args);
    }

    private static IEnumerable<LeafNode> Leaves(GroupNode group)
    {
        foreach (var child in group.Children)
        {
            if (child is LeafNode leaf) yield return leaf;
            else foreach (var nested in Leaves((GroupNode)child)) yield return nested;
        }
    }


    // Avalonia configuration, don't remove; also used by visual designer.
    public static AppBuilder BuildAvaloniaApp()
        => AppBuilder.Configure<App>()
            .UsePlatformDetect()
#if DEBUG
            .WithDeveloperTools()
#endif
            .WithInterFont()
            .LogToTrace();
}
