using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using System.Globalization;

namespace EcosystemUi.Room;

public enum ReceiptState { Sent, Working, Done, AlreadyDown, Failed, Cancelled }

/** The receipt of one action: its state, when it was given and its line (at most one line). */
public sealed record Receipt(ReceiptState State, DateTimeOffset At, string Text)
{
    public string Word => WordOf(State);

    public static string WordOf(ReceiptState state) => state switch
    {
        ReceiptState.Sent => "SENT",
        ReceiptState.Working => "WORKING",
        ReceiptState.Done => "DONE",
        ReceiptState.AlreadyDown => "ALREADY DOWN",
        ReceiptState.Failed => "FAILED",
        _ => "CANCELLED",
    };
}

/** The receipt line the control shows under its button: a lamp, its state word, the time and the text. */
public static class ReceiptView
{
    public static Control Build(Receipt receipt)
    {
        var grid = new Grid { ColumnDefinitions = new ColumnDefinitions("16,100,64,*"), MinHeight = 24 };
        var lamp = new Lamp { Size = 8, Fill = Brush(receipt.State), VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(2, 0, 0, 0) };
        var word = new TextBlock { Classes = { "mono" }, Text = receipt.Word, Foreground = Brush(receipt.State), VerticalAlignment = VerticalAlignment.Center };
        var at = new TextBlock { Classes = { "mono" }, Text = receipt.At.ToLocalTime().ToString("HH:mm:ss", CultureInfo.InvariantCulture), VerticalAlignment = VerticalAlignment.Center, Foreground = Palette.Brush("TextMutedBrush") };
        var text = new TextBlock { Classes = { "secondary" }, Text = receipt.Text, VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis };
        ToolTip.SetTip(text, receipt.Text);
        Grid.SetColumn(lamp, 0);
        Grid.SetColumn(word, 1);
        Grid.SetColumn(at, 2);
        Grid.SetColumn(text, 3);
        grid.Children.Add(lamp);
        grid.Children.Add(word);
        grid.Children.Add(at);
        grid.Children.Add(text);
        return grid;
    }

    public static IBrush? Brush(ReceiptState state) => state switch
    {
        ReceiptState.Done or ReceiptState.Sent => Palette.Brush("PositiveBrush"),
        ReceiptState.Working or ReceiptState.AlreadyDown => Palette.Brush("AmberBrush"),
        ReceiptState.Failed => Palette.Brush("NegativeBrush"),
        _ => Palette.Brush("LampOffBrush"),
    };
}
