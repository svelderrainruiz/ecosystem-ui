using System.Net;
using System.Net.Sockets;
using System.Text;

namespace EcosystemUi.Facts;

/** The client of the status gateway: the frame is 8192 ASCII bytes, served on the loopback after a request of three bytes. */
public static class Gateway
{
    public const int Port = 53161;
    public const int FrameBytes = 8192;

    /** Reads one frame; null when the gateway does not answer within the timeout. */
    public static async Task<string?> ReadAsync(TimeSpan timeout, CancellationToken cancellation)
    {
        using var client = new TcpClient();
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        stop.CancelAfter(timeout);
        try
        {
            await client.ConnectAsync(IPAddress.Loopback, Port, stop.Token);
            var stream = client.GetStream();
            await stream.WriteAsync("GET"u8.ToArray(), stop.Token);
            var buffer = new byte[FrameBytes];
            var total = 0;
            while (total < buffer.Length)
            {
                var read = await stream.ReadAsync(buffer.AsMemory(total), stop.Token);
                if (read == 0) break;
                total += read;
            }
            return Encoding.ASCII.GetString(buffer, 0, total).TrimEnd();
        }
        catch (Exception)
        {
            return null;
        }
    }
}
