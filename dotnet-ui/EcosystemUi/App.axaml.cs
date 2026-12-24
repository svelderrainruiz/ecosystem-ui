using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;

namespace EcosystemUi;

public partial class App : Application
{
    public static Func<MainWindow> Start { get; set; } = () => throw new InvalidOperationException("the main window was not given");

    public override void Initialize()
    {
        AvaloniaXamlLoader.Load(this);
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            desktop.MainWindow = App.Start();
        }

        base.OnFrameworkInitializationCompleted();
    }
}