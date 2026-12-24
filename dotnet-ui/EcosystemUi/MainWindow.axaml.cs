using Avalonia;
using System.Text.Json;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using EcosystemUi.Contracts;
using EcosystemUi.Views;

namespace EcosystemUi;

public partial class MainWindow : Window
{
    private readonly ReadingForm form = new();
    private readonly TextBlock status = new() { Margin = new Thickness(8, 4, 8, 4) };
    private readonly string version;

    public MainWindow(TypeCatalog catalog, string version, JsonElement? reading)
    {
        this.version = version;
        Title = "Ecosystem UI";
        Width = 960;
        Height = 720;
        var header = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
        header.Children.Add(new TextBlock { Text = "Ecosystem UI", FontSize = 22, FontWeight = FontWeight.Bold, Margin = new Thickness(12, 10, 0, 4) });
        header.Children.Add(Stamp(version));
        var scroll = new ScrollViewer { Content = form.Build(catalog.Form("Reading")), MaxHeight = 440 };
        var lead = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, Margin = new Thickness(8) };
        var message = new TextBox { PlaceholderText = "Message to the lead", MinWidth = 300 };
        var item = new TextBox { PlaceholderText = "Item to approve or to reject", MinWidth = 200 };
        var send = new Button { Content = "Send" };
        var approve = new Button { Content = "Approve" };
        var reject = new Button { Content = "Reject" };
        lead.Children.Add(message);
        lead.Children.Add(send);
        lead.Children.Add(item);
        lead.Children.Add(approve);
        lead.Children.Add(reject);
        var layout = new StackPanel();
        layout.Children.Add(header);
        layout.Children.Add(new Separator());
        layout.Children.Add(scroll);
        layout.Children.Add(lead);
        layout.Children.Add(status);
        Content = layout;

        send.Click += (_, _) => Decide("message", message.Text);
        approve.Click += (_, _) => Decide("approve", item.Text);
        reject.Click += (_, _) => Decide("reject", item.Text);
        if (reading is not null) form.Prefill(reading.Value);
        status.Text = $"{catalog.Types.Count} type definitions; the form of the Reading is built from them";
    }

    private static Control Stamp(string version) =>
        new Border
        {
            Background = Brushes.DarkSlateBlue,
            CornerRadius = new CornerRadius(4),
            Padding = new Thickness(8, 4, 8, 4),
            Margin = new Thickness(0, 10, 12, 4),
            HorizontalAlignment = HorizontalAlignment.Right,
            Child = new TextBlock { Text = version, Foreground = Brushes.White }
        };

    private void Decide(string kind, string? subject)
    {
        if (string.IsNullOrWhiteSpace(subject))
        {
            status.Text = "Write the message or the item first";
            return;
        }
        try
        {
            status.Text = $"{kind} of {subject} written to {Outbox.Write(kind, subject, version)}";
        }
        catch (Exception error)
        {
            status.Text = error.Message;
        }
    }
}
