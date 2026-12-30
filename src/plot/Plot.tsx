import { UUID } from "crypto";
import { useEffect, useMemo, useState } from "react";
import Plot from 'react-plotly.js';
import { ScatterData, Shape } from "plotly.js";
import { useTheme } from "@mui/material";
import { useMenu, useSim, useWindow } from 'src/contexts';
import { formatDatetime } from "src/utils";
import { FOOTER_HEIGHT, HEADER_HEIGHT, MENU_MIN_WIDTH } from "src/globals/CONSTANTS";
import { MarkerJSON, SimMetadata, SimulationData } from "src/types";




export const SimPlot = () => {
  const { palette } = useTheme();
  const { windowHeight, windowWidth } = useWindow();
  const [plotWidth, setPlotWidth] = useState(0);
  const [plotHeight, setPlotHeight] = useState(0);
  const [plotTranslateX, setPlotTranslateX] = useState(0);
  const simulation = useSim();
  const { menuWidth, openState } = useMenu();

  //=========================================================================================

  // Set height from constants
  useEffect(() => {
    setPlotHeight(
      windowHeight - HEADER_HEIGHT - FOOTER_HEIGHT
    );
  }, [windowHeight]);

  // Manually set width and translation.  This is actually an optimization from resize observers :)
  useEffect(() => {
    setPlotWidth(
      openState ?
        windowWidth - menuWidth : windowWidth
    );
    setPlotTranslateX(
      openState ? 0 : -MENU_MIN_WIDTH
    );
  }, [openState, windowWidth, menuWidth]);

  //=================================================================================

  const { start, stop } = simulation.saveState.xDomain;

  //=========================================================================================

  ///////////////
  // Plot Data //
  ///////////////

  //Back-reference accounts from traceIdx (curveNumber) 
  const traceMap = new Map();

  /*Simdata -> PlotlyData */
  const formatData = (simData?: SimulationData) => {
    if (!simData) return [];

    const timeDomain = simData.timeDomain;
    const formattedTimes = timeDomain.map(time => formatDatetime(time, 'plot'));
    const accountsData = simData.accountsData;

    let traceIdx = 0;

    const traces = Object.entries(accountsData)
      .filter(([id, _]) => //Filter out all non-visible accounts
        simulation.saveState.accounts[id as UUID]?.display.visible ?? false
      ).map(//to traces
        ([id, accData]) => {
          //Add id to back-map
          traceMap.set(traceIdx, id);
          traceIdx++;

          const labels = formattedTimes.map((time, idx) =>
            `$${accData.bals[idx]?.toFixed(2)}<br>${time}`);
          const lineStyle = simulation.saveState.accounts[id as UUID].display.line;

          return {
            x: formattedTimes,
            y: accData.bals,
            name: accData.account.name,
            hovertemplate: labels,
            mode: 'lines',
            line: { width: 2, simplify: true, ...lineStyle },
          } as ScatterData;
        }
      );

    return traces;
  };

  // Formatted Data
  const traces = useMemo(() => formatData(simulation.simData),
    [simulation.simData, simulation.saveState.accounts]);

  //=================================================================================

  /////////////
  // Markers //
  /////////////

  const formatMarkers = (markers: Record<UUID, MarkerJSON>) => {
    if (!markers) return { markerShapes: [], markerTraces: [] };

    // Filter Visible
    const visibleMarkers = Object.entries(markers)
      .filter(([id, marker]) => {
        if (marker.time < start || marker.time > stop) return false;
        return markers[id as UUID].display.visible ?? false;
      });

    const markerData = visibleMarkers.map(([id, _]) => {
      const marker = markers[id as UUID];
      const markerTime = formatDatetime(marker.time, 'plot');
      const label = `${marker.name}<br>${markerTime}`;

      return {
        shape: {
          type: 'line',
          x0: markerTime, x1: markerTime,
          y0: 0, y1: 1,
          xref: 'x', yref: 'paper',
          line: { width: 2, ...marker.display.line }
        } as Partial<Shape>,
        trace: {
          x: [markerTime],
          y: [0],
          name: '',
          mode: 'markers',
          marker: { size: 1, opacity: 0 },
          line: marker.display.line,
          hovertemplate: label,
          showlegend: false
        } as ScatterData
      };
    });

    return {
      markerShapes: markerData.map(m => m.shape),
      markerTraces: markerData.map(m => m.trace)
    };
  };

  const { markerShapes, markerTraces } = useMemo(() =>
    formatMarkers(simulation.saveState.markers),
    [simulation.saveState.markers, Object.keys(simulation.saveState.markers).join(',')]
  );

  //=================================================================================

  //////////////
  // Metadata //
  //////////////

  const formatMetadata = (metadata: SimMetadata) => {
    const metadataData = [];

    for (const accountId in metadata) {
      const accountMetadata = metadata[accountId as UUID];
      const account = simulation.saveState.accounts[accountId as UUID];
      const accountName = account.args.name ?? account.accountType;

      for (const time in accountMetadata) {
        let traceString = "";

        for (const eventData of accountMetadata[time]) {
          const balanceStatus = eventData.balanceStatus;

          if (balanceStatus !== undefined) {
            const { eventId } = balanceStatus;
            const event = simulation.saveState.events[eventId as UUID];
            const eventName = event.args.name ?? event.eventType;
            traceString += `<br>- ${eventName}`;
          };
        };

        if (!!traceString) {
          const metadataTime = formatDatetime(Number(time), 'plot')
          metadataData.push({
            shape: {
              type: 'line',
              x0: metadataTime, x1: metadataTime,
              y0: 0, y1: 1,
              xref: 'x', yref: 'paper',
              line: { 
                width: 3,
                color: "red"
              }
            } as Partial<Shape>,
            trace: {
              x: [metadataTime],
              y: [0],
              name: '',
              mode: 'markers',
              marker: { size: 1, opacity: 0 },
              line: { color: 'red' },
              hovertemplate: `Account: ${accountName}<br>Events: ${traceString}`,
              showlegend: false
            } as ScatterData
          });
        };
      };
    };

    return {
      metadataShapes: metadataData.map(data => data.shape),
      metadataTraces: metadataData.map(data => data.trace),
    };
  };

  const { metadataShapes, metadataTraces } = useMemo(() => 
    formatMetadata(simulation.simData?.metadata ?? {}), 
    [JSON.stringify(simulation.simData?.metadata), simulation.saveState.settings.showOverdrafts],
  );

  //=========================================================================================

  ////////////////////////
  // Chart Interactions //
  ////////////////////////

  const handleClick = (event: Plotly.PlotMouseEvent) => {
    const traceIdx = event.points[0].curveNumber;
    console.log(traceMap.get(traceIdx));
    console.log(simulation.saveState.accounts[traceMap.get(traceIdx)]);
    //Do something with this!
  };

  //=========================================================================================
  return (
    <Plot
      style={{ color: 'black', transform: `translateX(${plotTranslateX}px)` }}
      data={[
        ...traces, 
        ...markerTraces, 
        ...(simulation.saveState.settings.showOverdrafts ? metadataTraces : []),
      ]}
      onClick={handleClick}
      config={{ displayModeBar: false }}
      layout={{
        //=================================================================================
        // Styles
        //=================================================================================
        title: "Simulation Data",
        plot_bgcolor: palette.primary.main,
        paper_bgcolor: palette.primary.main,
        width: plotWidth,
        height: plotHeight,
        autosize: true,
        margin: { l: 0, r: 4, t: 4, b: 20 }, // Reduce margins
        hovermode: 'x',
        font: {
          shadow: '0px 0px 1px #000000'
        },
        showlegend: false,
        legend: {
          x: 0.25, y: 0.95, // Inside the graph
          xanchor: 'right', yanchor: 'top'
        },
        //=================================================================================
        // Axis
        //=================================================================================
        xaxis: {
          title: "Time",
          tickfont: { color: palette.primary.contrastText },
          color: palette.primary.contrastText,
          ticklabelposition: 'outside',
          range: [formatDatetime(start, 'plot'), formatDatetime(stop, 'plot')]
        },
        yaxis: {
          title: "Balance",
          tickfont: { color: palette.primary.contrastText },
          tickprefix: '$',
          color: palette.primary.contrastText,
          ticklabelposition: 'inside top',
          rangemode: 'tozero',
        },
        //=================================================================================
        // Markers
        //=================================================================================
        shapes: [
          ...markerShapes, 
          ...(simulation.saveState.settings.showOverdrafts ? metadataShapes : [])
        ]
      }}
    />
  );
};

