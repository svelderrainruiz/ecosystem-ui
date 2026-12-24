using System.Globalization;
using Avalonia;
using System.Text.Json;
using System.Text.Json.Nodes;
using Avalonia.Controls;
using Avalonia.Layout;
using EcosystemUi.Contracts;

namespace EcosystemUi.Views;

/** Builds the controls of a form from a tree of form nodes and reads them back into a value tree of JSON kinds. */
public sealed class ReadingForm
{
    private readonly Dictionary<string, Control> inputs = [];

    public Control Build(GroupNode root)
    {
        var panel = new StackPanel { Orientation = Orientation.Vertical, Spacing = 6, Margin = new Thickness(8) };
        panel.Children.Add(Panel(root));
        return panel;
    }

    private Control Panel(GroupNode group)
    {
        var grid = new Grid { ColumnDefinitions = new ColumnDefinitions("Auto,*") };
        foreach (var child in group.Children) grid.RowDefinitions.Add(new RowDefinition(GridLength.Auto));
        var row = 0;
        foreach (var child in group.Children)
        {
            var label = new TextBlock { Text = child.Label, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 12, 0), MinWidth = 140 };
            Grid.SetRow(label, row);
            var input = child is GroupNode nested ? Panel(nested) : Leaf((LeafNode)child);
            Grid.SetRow(input, row);
            Grid.SetColumn(input, 1);
            grid.Children.Add(label);
            grid.Children.Add(input);
            row++;
        }
        return new Expander { Header = group.Label, IsExpanded = true, Content = grid, Margin = new Thickness(0, 0, 0, 6) };
    }

    private Control Leaf(LeafNode leaf)
    {
        Control input = leaf.Kind switch
        {
            "enum" => new ComboBox { ItemsSource = leaf.Items.ToList(), SelectedIndex = leaf.Items.Count > 0 ? 0 : -1, MinWidth = 180, HorizontalAlignment = HorizontalAlignment.Left },
            "boolean" => new CheckBox(),
            _ => new TextBox { MinWidth = 180, PlaceholderText = leaf.Labview }
        };
        inputs[leaf.Path] = input;
        return input;
    }

    /** Prefills the form from a Reading read as JSON (a missing path keeps its default). */
    public void Prefill(JsonElement value)
    {
        foreach (var (path, input) in inputs)
        {
            var current = value;
            var found = true;
            foreach (var part in path.Split('.').Skip(1))
            {
                if (current.ValueKind != JsonValueKind.Object || !current.TryGetProperty(part, out current)) { found = false; break; }
            }
            if (!found) continue;
            switch (input)
            {
                case ComboBox combo:
                    var index = combo.ItemsSource!.Cast<string>().ToList().IndexOf(current.ToString());
                    combo.SelectedIndex = index;
                    break;
                case CheckBox check: check.IsChecked = current.ValueKind == JsonValueKind.True; break;
                case TextBox text: text.Text = current.ToString(); break;
            }
        }
    }

    /** The values of the form, a JSON object of the leaves keyed by field name (a leaf keeps its text when it does not parse). */
    public JsonObject Values()
    {
        var root = new JsonObject();
        foreach (var (path, input) in inputs)
        {
            var parts = path.Split('.');
            var current = root;
            foreach (var part in parts.Skip(1).SkipLast(1))
            {
                if (!current.ContainsKey(part) || current[part] is not JsonObject child) { child = new JsonObject(); current[part] = child; }
                current = child;
            }
            var name = parts.Last();
            current[name] = input switch
            {
                ComboBox combo => JsonValue.Create(combo.SelectedIndex >= 0 ? combo.ItemsSource!.Cast<string>().ElementAt(combo.SelectedIndex) : null),
                CheckBox check => JsonValue.Create(check.IsChecked == true),
                TextBox text => JsonValue.Create(text.Text),
                _ => JsonValue.Create((string?)null)
            };
        }
        return root;
    }
}
