# ASP.NET Core Organizational Chart

## Description and purpose

This sample displays a post-sales organization as an interactive organizational chart. The chart data is read from `wwwroot/data/org-chart.json`, bound to the Syncfusion® ASP.NET Core Diagram, and arranged as a reporting hierarchy.

## Features

### Data-bound organizational chart

The diagram maps each record's `Id` to its parent through `ReportingPerson`, then uses the Syncfusion organizational-chart layout to arrange the hierarchy.

```cshtml
<e-diagram-datasourcesettings id="Id"
                              parentId="ReportingPerson"
                              dataSource="new DataManager(){ Data = @Model.Data }">
</e-diagram-datasourcesettings>
<e-diagram-layout type="OrganizationalChart"
                  horizontalSpacing="50"
                  verticalSpacing="50"
                  getLayoutInfo="@getLayoutInfo">
</e-diagram-layout>
```

The page model validates that the chart has one root, unique IDs, and valid parent references before rendering it. The data source records use `id`, `name`, `reportingPerson`, `imageUrl`, and `designation` fields. The page model also derives display-only values (`AccentColor`, `Department`, `ReportCount`) without changing the data file.

### Employee cards

The node template in `wwwroot/js/org-chart.js` renders a 268 × 104 card with a portrait in a department-coloured ring, the name, the role line, and a footer with the department and the location (or the number of direct reports). Status tags such as *To be hired*, *Resigned*, *On hold* and *Engagement ending* are read from the existing name and designation text. Hovering a card shows its full, untruncated details.

```javascript
function getNodeDefaults(node) {
    node.width = 268;
    node.height = 104;
    node.shape = { type: 'Basic', shape: 'Rectangle', cornerRadius: 12 };
    return node;
}
```

### Placeholder portraits

Cards whose `imageUrl` is empty or the generic `/images/image.png` get an illustrated placeholder from `wwwroot/images/avatars`. The same person always gets the same portrait. To use real photos, either set `imageUrl` per record (absolute URLs and app-relative paths are both supported) or replace the files in the avatars folder.

### Navigation

The diagram supports drag-to-pan and Ctrl + mouse wheel zoom. The toolbar above the chart adds zoom in and out, **Fit to screen**, and **Back to top**, which returns to the starting view.

### Reverse-proxy base path

The application defaults to `/aspnet-core-diagram-organizational-chart` (`BasePath`). It works whether the proxy keeps the prefix (`/base/page`) or strips it (`/page`), and also honours a trusted `X-Forwarded-Prefix` header. All pages, static files and generated URLs use `~/` paths, so they carry the prefix automatically. A request to `/base` is redirected to `/base/`.

Forwarded headers (`X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Forwarded-Prefix`) are accepted only from trusted proxies. See [Deployment](#deployment).

## Deployment

### Supported topology

The ASP.NET Core app runs on a Linux origin: Azure App Service (Linux, code or container), Cloud Run, or any host that runs the included `Dockerfile`. Cloudflare and Google Cloud Load Balancing sit in front of it:

```text
Browser ─► Cloudflare (DNS proxy, optional Worker) ─► Google Cloud Load Balancer ─► Linux origin (this app)
```

Cloudflare Workers cannot run ASP.NET Core. If you want a Worker in the path, use `deploy/cloudflare-worker/worker.js`; it only forwards the sub-path to the origin.

### Configuration reference

| Setting | Purpose |
| --- | --- |
| `BasePath` | Public URL prefix. Empty to host at the root. |
| `ForwardedHeaders:KnownNetworks` | CIDR ranges of trusted proxies (Cloudflare and Google LB ranges are in `deploy/appsettings.Production.example.json`). |
| `ForwardedHeaders:KnownProxies` | Single trusted proxy IPs, such as the LB frontend IP. |
| `ForwardedHeaders:ForwardLimit` | Number of proxy hops to unwind; 3 for Cloudflare → Google LB → App Service. |
| `ForwardedHeaders:TrustAllProxies` | Trust any sender. Use only when the origin accepts traffic from the load balancer alone. |
| `ForwardedHeaders:AllowedHosts` | Public host names accepted from `X-Forwarded-Host`. |
| `AllowedHosts` | Host header filtering, for example `org.example.com;*.azurewebsites.net`. |
| `Hosting:UseHttpsRedirection`, `Hosting:UseHsts` | HTTPS redirect and HSTS. Safe behind TLS-terminating proxies once forwarded headers are trusted. |
| `Syncfusion:LicenseKey` | Syncfusion license key; removes the trial banner. |

In App Service, set these as application settings with `__` as the separator, for example `ForwardedHeaders__KnownNetworks__0=35.191.0.0/16` and `Syncfusion__LicenseKey=...`. Do not also set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`, because that adds a second forwarded-headers middleware.

### Google Cloud Load Balancer

1. Create a global external Application Load Balancer with a Google-managed certificate for the custom domain.
2. Point a backend service at the origin (an internet NEG for App Service, or a serverless NEG for Cloud Run).
3. For App Service, add the custom request header `Host: <app>.azurewebsites.net` on the backend service; the public host still reaches the app through `X-Forwarded-Host`.
4. Configure the health check path `/aspnet-core-diagram-organizational-chart/healthz` (or `/healthz`).
5. Add a URL map path rule for `/aspnet-core-diagram-organizational-chart/*` if the domain hosts other apps. Leave the prefix in place or strip it; both work.

### Cloudflare

1. Proxy the custom domain's DNS record through Cloudflare and set SSL/TLS mode to **Full (strict)**.
2. Turn on **Always Use HTTPS**.
3. Static assets are fingerprinted (`?v=` hash) and sent with long-lived cache headers, so they are safe to cache at the edge. Do not cache HTML pages.

### Linux container

```sh
docker build -t org-chart .
docker run -p 8080:8080 -e Syncfusion__LicenseKey=<key> org-chart
# http://localhost:8080/aspnet-core-diagram-organizational-chart/
```

When the app runs on more than one instance, persist the ASP.NET Core data protection keys (for example to Azure Blob Storage) if you add forms or authentication later.

## Folder structure

```text
ASP-Core-sample/
├── Pages/
│   ├── Index.cshtml           # Diagram, data binding, layout, and view toolbar
│   ├── Index.cshtml.cs        # Loads and validates chart data
│   ├── Error.cshtml
│   ├── Privacy.cshtml
│   └── Shared/
│       └── _Layout.cshtml     # Shared page layout and Syncfusion assets
├── Properties/
│   └── launchSettings.json
├── wwwroot/
│   ├── data/
│   │   └── org-chart.json     # Organization hierarchy
│   ├── images/
│   │   ├── image.png          # Fallback placeholder
│   │   └── avatars/           # Placeholder portraits
│   ├── js/
│   │   └── org-chart.js       # Diagram node template and behavior
│   └── css/
│       └── site.css           # Page and chart layout
├── deploy/
│   ├── appsettings.Production.example.json   # Cloudflare + Google LB proxy settings
│   └── cloudflare-worker/                    # Optional sub-path forwarding Worker
├── appsettings.json           # Base path, forwarded-proxy and hosting settings
├── Dockerfile                 # Linux container image
├── Program.cs                 # ASP.NET Core middleware and Razor Pages
└── ASP-Core-sample.csproj
```

## How to run the sample

1. Install the .NET 10 SDK.
2. From the project directory, restore and run the sample:

   ```sh
   dotnet restore
   dotnet run --launch-profile http
   ```

3. Open the sample at:

   ```text
   http://localhost:5054/aspnet-core-diagram-organizational-chart/
   ```

To use a different external prefix, set `BasePath` in `appsettings.json` or provide it through configuration, for example:

```sh
BasePath=/company-chart dotnet run --launch-profile http
```

For a reverse-proxy deployment, see [Deployment](#deployment).

## Syncfusion documentation

- [Data binding in ASP.NET Core Diagram](https://help.syncfusion.com/diagram-sdk/asp-net-core/data-binding)
- [Automatic layout in ASP.NET Core Diagram](https://help.syncfusion.com/diagram-sdk/asp-net-core/automatic-layout)
- [Nodes in ASP.NET Core Diagram](https://help.syncfusion.com/diagram-sdk/asp-net-core/nodes)
- [Configure ASP.NET Core to work with proxy servers and load balancers](https://learn.microsoft.com/aspnet/core/host-and-deploy/proxy-load-balancer)
